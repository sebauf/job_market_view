from datetime import datetime, timedelta

from conftest import make_offer

from src.collect.close_offers import close_missing_offers
from src.collect.store import ZSTD_STORAGE_ENGINE, ensure_collections, ensure_indexes, save_offers

T = datetime(2026, 12, 1, 8, 0)


def test_relire_une_offre_ne_cree_pas_de_doublon(db, now):
    offer = make_offer("A1", T)
    save_offers(db, [offer], "scan-1", now)
    save_offers(db, [offer], "scan-2", now + timedelta(days=1))
    assert db.offers.count_documents({}) == 1
    assert db.offers_raw.count_documents({}) == 1
    stored = db.offers.find_one({"_id": "A1"})
    assert stored["firstSeenAt"] == now
    assert stored["lastSeenAt"] == now + timedelta(days=1)
    assert stored["lastScanId"] == "scan-2"


def test_une_actualisation_ajoute_une_version_brute(db, now):
    save_offers(db, [make_offer("A1", T)], "scan-1", now)
    updated = make_offer("A1", T, dateActualisation="2026-12-05T10:00:00.000Z", intitule="Nouveau titre")
    save_offers(db, [updated], "scan-2", now + timedelta(days=1))
    assert db.offers_raw.count_documents({"offerId": "A1"}) == 2
    assert db.offers.find_one({"_id": "A1"})["payload"]["intitule"] == "Nouveau titre"


def test_les_coordonnees_du_recruteur_ne_sont_jamais_stockees(db, now):
    offer = make_offer("A1", T, contact={"nom": "Mme X", "courriel": "x@example.com"})
    save_offers(db, [offer], "scan-1", now)
    assert "contact" not in db.offers.find_one({"_id": "A1"})["payload"]
    assert "contact" not in db.offers_raw.find_one({"offerId": "A1"})["payload"]


def _complete_scan(db, started_at):
    db.ingestion_runs.insert_one({"_id": f"s{started_at:%d}", "kind": "full_scan", "startedAt": started_at, "complete": True})


class TestFermeture:
    def test_offre_absente_deux_balayages_complets_est_fermee(self, db, now):
        day1, day2, day3 = now, now + timedelta(days=1), now + timedelta(days=2)
        save_offers(db, [make_offer("GONE", T), make_offer("STAY", T)], "s1", day1)
        _complete_scan(db, day1)
        save_offers(db, [make_offer("STAY", T)], "s2", day2)
        _complete_scan(db, day2)
        assert close_missing_offers(db, day2) == 0  # absente d'un seul balayage
        save_offers(db, [make_offer("STAY", T)], "s3", day3)
        _complete_scan(db, day3)
        assert close_missing_offers(db, day3) == 1
        gone = db.offers.find_one({"_id": "GONE"})
        assert (gone["status"], gone["closedAt"], gone["lastSeenAt"]) == ("closed", day3, day1)
        assert db.offers.find_one({"_id": "STAY"})["status"] == "open"

    def test_un_balayage_incomplet_ne_compte_pas(self, db, now):
        save_offers(db, [make_offer("A1", T)], "s1", now)
        _complete_scan(db, now)
        db.ingestion_runs.insert_one({"_id": "x", "kind": "full_scan", "startedAt": now + timedelta(days=1), "complete": False})
        db.ingestion_runs.insert_one({"_id": "y", "kind": "full_scan", "startedAt": now + timedelta(days=2), "complete": False})
        assert close_missing_offers(db, now + timedelta(days=2)) == 0

    def test_offre_fermee_qui_reapparait_est_rouverte(self, db, now):
        save_offers(db, [make_offer("A1", T)], "s1", now)
        db.offers.update_one({"_id": "A1"}, {"$set": {"status": "closed", "closedAt": now}})
        save_offers(db, [make_offer("A1", T)], "s9", now + timedelta(days=5))
        stored = db.offers.find_one({"_id": "A1"})
        assert (stored["status"], stored["closedAt"]) == ("open", None)


def test_une_base_neuve_cree_offers_et_offers_raw_en_zstd(db, created_collection_options):
    ensure_collections(db)
    assert created_collection_options == {
        "offers": {"storageEngine": ZSTD_STORAGE_ENGINE},
        "offers_raw": {"storageEngine": ZSTD_STORAGE_ENGINE},
    }
    assert ZSTD_STORAGE_ENGINE == {"wiredTiger": {"configString": "block_compressor=zstd"}}


def test_une_collection_existante_est_laissee_telle_quelle(db, created_collection_options):
    db.offers.insert_one({"_id": "A1"})  # création implicite, comme une base d'avant zstd
    ensure_collections(db)
    assert set(created_collection_options) == {"offers_raw"}
    assert db.offers.find_one({"_id": "A1"}) == {"_id": "A1"}


def test_creer_les_collections_deux_fois_est_sans_effet(db, created_collection_options):
    ensure_collections(db)
    ensure_collections(db)
    ensure_indexes(db)
    assert set(created_collection_options) == {"offers", "offers_raw"}
