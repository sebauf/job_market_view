from datetime import timedelta

from conftest import FakeOfferApi, offers_spread

from src.collect.full_scan import run_full_scan
from src.collect.slicing import root_slices
from src.collect.full_scan import ROOT_WINDOW, SCAN_LOOKBACK
from src.collect.store import ZSTD_STORAGE_ENGINE


def test_balayage_complet_enregistre_et_toutes_les_offres_ecrites(db, now):
    offers = offers_spread(2500, now - timedelta(days=40), timedelta(minutes=20))
    result = run_full_scan(db, FakeOfferApi(offers), now)
    assert result.complete
    assert result.distinct_offers == result.expected_total == 2500
    assert db.offers.count_documents({"status": "open"}) == 2500
    run = db.ingestion_runs.find_one({"_id": result.scan_id})
    assert run["complete"] is True and run["coverageRatio"] == 1.0
    assert run["failedSlices"] == [] and "finishedAt" in run


def test_le_balayage_cree_les_collections_d_offres_en_zstd_avant_d_ecrire(db, now, created_collection_options):
    run_full_scan(db, FakeOfferApi(offers_spread(10, now - timedelta(days=5), timedelta(hours=1))), now)
    assert created_collection_options["offers"] == {"storageEngine": ZSTD_STORAGE_ENGINE}
    assert created_collection_options["offers_raw"] == {"storageEngine": ZSTD_STORAGE_ENGINE}


def test_offres_trop_anciennes_rendent_le_balayage_incomplet(db, now):
    recent = offers_spread(100, now - timedelta(days=5), timedelta(hours=1))
    ancient = offers_spread(10, now - SCAN_LOOKBACK - timedelta(days=30), timedelta(hours=1), prefix="X")
    result = run_full_scan(db, FakeOfferApi(recent + ancient), now)
    assert not result.complete
    assert result.distinct_offers == 100 and result.expected_total == 110


def test_balayage_avec_tranche_en_echec_ne_ferme_rien(db, now):
    offers = offers_spread(50, now - timedelta(days=3), timedelta(hours=1))
    db.offers.insert_one({"_id": "OLD", "status": "open", "lastSeenAt": now - timedelta(days=10)})
    for day in (5, 4):
        db.ingestion_runs.insert_one({"_id": f"d{day}", "kind": "full_scan", "startedAt": now - timedelta(days=day), "complete": True})
    failing = {root_slices(now, SCAN_LOOKBACK, ROOT_WINDOW)[0].filters()["minCreationDate"]}
    result = run_full_scan(db, FakeOfferApi(offers, failing=failing), now)
    assert not result.complete and result.closed_offers == 0
    assert db.offers.find_one({"_id": "OLD"})["status"] == "open"


def test_balayage_complet_ferme_les_offres_disparues(db, now):
    offers = offers_spread(50, now - timedelta(days=3), timedelta(hours=1))
    db.offers.insert_one({"_id": "OLD", "status": "open", "lastSeenAt": now - timedelta(days=10)})
    db.ingestion_runs.insert_one({"_id": "d5", "kind": "full_scan", "startedAt": now - timedelta(days=5), "complete": True})
    result = run_full_scan(db, FakeOfferApi(offers), now)
    assert result.complete and result.closed_offers == 1
