from datetime import datetime

from src.aggregate.job_profiles import (
    ALL_JOBS,
    COLLECTION,
    DAILY_RETENTION_DAYS,
    TOP_ITEMS,
    compute_job_profiles,
    compute_profiles,
    dates_to_purge,
)
from src.refine.requirements import KIND_SCHEDULE, KIND_SKILL


def offre(rome="M1805", skills=(), schedule=None, status="open", offer_id=None):
    return {
        "_id": offer_id or f"{rome}-{len(skills)}-{schedule}",
        "status": status,
        "payload": {
            "romeCode": rome,
            "romeLibelle": f"Libellé {rome}",
            "competences": [{"code": code, "libelle": f"Compétence {code}", "exigence": ex} for code, ex in skills],
            "dureeTravailLibelle": schedule,
        },
    }


def ligne(rows, rome):
    return next(row for row in rows if row["romeCode"] == rome)


def test_compte_par_metier_et_france_entiere():
    rows = compute_profiles([
        offre(skills=[("1", "E"), ("2", "S")], schedule="35H\nTravail en journée"),
        offre(skills=[("1", "S")]),
        offre(rome="K2204", skills=[("1", "E")]),
    ])
    metier = ligne(rows, "M1805")
    assert metier["openOffers"] == 2
    assert metier["romeLabel"] == "Libellé M1805"
    assert metier["offersWith"][KIND_SKILL] == 2
    assert metier["offersWith"][KIND_SCHEDULE] == 1
    assert metier["items"][KIND_SKILL] == [
        {"key": "1", "label": "Compétence 1", "offers": 2, "required": 1},
        {"key": "2", "label": "Compétence 2", "offers": 1, "required": 0},
    ]
    france = ligne(rows, ALL_JOBS)
    assert france["openOffers"] == 3
    assert france["romeLabel"] is None
    assert france["items"][KIND_SKILL][0] == {"key": "1", "label": "Compétence 1", "offers": 3, "required": 2}


def test_palmares_tronque_au_maximum_du_genre():
    many = [(str(i), "S") for i in range(TOP_ITEMS[KIND_SKILL] + 5)]
    rows = compute_profiles([offre(skills=many)])
    assert len(ligne(rows, "M1805")["items"][KIND_SKILL]) == TOP_ITEMS[KIND_SKILL]


def test_purge_garde_la_retention_et_les_premiers_du_mois():
    dates = ["2026-01-01", "2026-01-15", "2026-08-13", "2026-12-11"]
    assert DAILY_RETENTION_DAYS == 120
    assert dates_to_purge(dates, "2026-12-11") == ["2026-01-15"]


def test_ecrit_la_photographie_du_dernier_balayage_et_la_rejoue(db):
    db.ingestion_runs.insert_one({"_id": "scan", "kind": "full_scan", "startedAt": datetime(2026, 12, 11, 1, 30)})
    db.offers.insert_many([
        offre(skills=[("1", "E")], offer_id="a"),
        offre(skills=[("1", "E")], status="closed", offer_id="b"),
    ])
    now = datetime(2026, 12, 11, 3, 0)
    summary = compute_job_profiles(db, now)
    assert summary["date"] == "2026-12-11"
    assert summary["openOffers"] == 1
    compute_job_profiles(db, now)
    rows = list(db[COLLECTION].find())
    assert sorted(row["_id"] for row in rows) == ["2026-12-11|*", "2026-12-11|M1805"]
    assert all(row["scanId"] == "scan" for row in rows)
