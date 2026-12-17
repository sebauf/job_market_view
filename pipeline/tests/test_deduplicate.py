"""Rapprochement entre sources et fermeture des offres des autres sources."""
from datetime import datetime, timedelta

from src.collect.close_offers import close_missing_offers
from src.refine.dedup_key import dedup_key, folded_title
from src.refine.deduplicate import duplicate_ids, maintain_partner_offers
from src.sources import ADZUNA, FRANCE_TRAVAIL, PUBLIC_SERVICE


def test_la_mention_de_genre_ne_compte_pas():
    assert folded_title("Aide-Soignant (H/F)") == "aide soignant"
    assert folded_title("Aide soignant F/H/X") == "aide soignant"
    assert folded_title("Chef (h/f) de rang") == "chef de rang"


def test_pas_de_cle_sans_employeur_ni_departement():
    assert dedup_key("Aide-soignant", "ehpad", "75") == "aide soignant|ehpad|75"
    assert dedup_key("Aide-soignant", None, "75") is None
    assert dedup_key("Aide-soignant", "ehpad", None) is None
    assert dedup_key("H/F", "ehpad", "75") is None


def member(offer_id: str, source: str | None, day: int) -> dict:
    return {"_id": offer_id, "source": source, "firstSeenAt": datetime(2026, 12, day)}


def test_france_travail_l_emporte_et_n_est_jamais_marque():
    members = [member("1", FRANCE_TRAVAIL, 5), member("2", None, 6), member("a", ADZUNA, 1), member("c", PUBLIC_SERVICE, 2)]
    assert duplicate_ids(members) == {"a", "c"}


def test_entre_autres_sources_la_premiere_vue_reste():
    assert duplicate_ids([member("b", ADZUNA, 3), member("a", PUBLIC_SERVICE, 2)]) == {"b"}
    assert duplicate_ids([member("1", FRANCE_TRAVAIL, 1), member("2", FRANCE_TRAVAIL, 1)]) == set()


def offer(offer_id: str, source: str | None, key: str | None, status: str = "open", **extra) -> dict:
    document = {"_id": offer_id, "status": status, "firstSeenAt": datetime(2026, 12, 1), "normalized": {"dedupKey": key}}
    if source is not None:
        document["source"] = source
    return document | extra


def test_le_dedoublonnage_marque_puis_rend_a_la_liste(db, now):
    db.offers.insert_many(
        [
            offer("FT1", None, "k"),
            offer("adzuna-1", ADZUNA, "k", expiresAt=now + timedelta(days=5)),
            offer("adzuna-2", ADZUNA, "autre", expiresAt=now + timedelta(days=5)),
        ]
    )
    summary = maintain_partner_offers(db, now)
    assert summary["marked"] == 1
    assert db.offers.find_one({"_id": "adzuna-1"})["status"] == "duplicate"
    assert db.offers.find_one({"_id": "adzuna-2"})["status"] == "open"

    db.offers.update_one({"_id": "FT1"}, {"$set": {"status": "closed"}})
    summary = maintain_partner_offers(db, now)
    assert summary["restored"] == 1
    assert db.offers.find_one({"_id": "adzuna-1"})["status"] == "open"


def test_une_offre_expiree_se_ferme_et_rouvre_si_sa_fin_est_repoussee(db, now):
    db.offers.insert_many(
        [
            offer("csp-1", PUBLIC_SERVICE, None, expiresAt=now - timedelta(hours=1)),
            offer("csp-2", PUBLIC_SERVICE, None, status="closed", expiresAt=now + timedelta(days=3)),
            offer("FT1", FRANCE_TRAVAIL, None, expiresAt=now - timedelta(days=1)),
        ]
    )
    summary = maintain_partner_offers(db, now)
    assert (summary["closed"], summary["reopened"]) == (1, 1)
    assert db.offers.find_one({"_id": "csp-1"})["status"] == "closed"
    assert db.offers.find_one({"_id": "csp-2"})["status"] == "open"
    assert db.offers.find_one({"_id": "FT1"})["status"] == "open"


def test_le_balayage_france_travail_ne_ferme_pas_les_autres_sources(db, now):
    db.ingestion_runs.insert_many(
        [
            {"kind": "full_scan", "complete": True, "startedAt": now - timedelta(days=1)},
            {"kind": "full_scan", "complete": True, "startedAt": now},
        ]
    )
    old = now - timedelta(days=10)
    db.offers.insert_many(
        [
            offer("FT1", None, None, lastSeenAt=old),
            offer("adzuna-1", ADZUNA, None, lastSeenAt=old),
        ]
    )
    assert close_missing_offers(db, now) == 1
    assert db.offers.find_one({"_id": "adzuna-1"})["status"] == "open"
