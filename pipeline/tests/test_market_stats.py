from datetime import datetime, timedelta

import pytest

from src.aggregate.market_stats import (
    COLLECTION,
    DEFAULT_WINDOW,
    LEVEL_DEPARTEMENT,
    LEVEL_NATIONAL,
    LEVEL_ROME,
    LEVEL_ROME_DEPARTEMENT,
    UNKNOWN,
    compute_market_stats,
    compute_rows,
    distribution,
    parse_api_date,
    photo_date,
)

AS_OF = datetime(2026, 12, 9, 1, 30)
WINDOW_START = AS_OF - timedelta(days=1)


def offre(offer_id, *, status="open", rome="M1805", dep="75", created_days_ago=10.0, salary=None,
          first_seen=AS_OF - timedelta(days=5), closed_at=None, last_seen=None):
    created = AS_OF - timedelta(days=created_days_ago)
    salaire = (
        {"status": "parsed", "currency": "EUR", "basis": "gross", "fullTimeAnnualMin": salary, "flags": []}
        if salary is not None
        else {"status": "absent"}
    )
    return {
        "_id": offer_id,
        "status": status,
        "firstSeenAt": first_seen,
        "lastSeenAt": last_seen or AS_OF,
        "closedAt": closed_at,
        "payload": {
            "romeCode": rome,
            "romeLibelle": f"Libellé {rome}" if rome else None,
            "dateCreation": created.strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        },
        "normalized": {"location": {"departementCode": dep}, "salary": salaire},
    }


def ligne(rows, level, rome=None, dep=None):
    return next(r for r in rows if (r["level"], r["romeCode"], r["departementCode"]) == (level, rome, dep))


def test_distribution_mediane_et_quartiles():
    assert distribution([]) == {"sampleSize": 0, "median": None, "q1": None, "q3": None}
    assert distribution([7.0]) == {"sampleSize": 1, "median": 7.0, "q1": 7.0, "q3": 7.0}
    assert distribution([4, 1, 3, 2, 5]) == {"sampleSize": 5, "median": 3, "q1": 2, "q3": 4}


def test_date_api_avec_ou_sans_milliemes():
    assert parse_api_date("2026-12-01T08:15:00.000Z") == datetime(2026, 12, 1, 8, 15)
    assert parse_api_date("2026-12-01T08:15:00Z") == datetime(2026, 12, 1, 8, 15)
    assert parse_api_date("n'importe quoi") is None
    assert parse_api_date(None) is None


def test_jour_de_la_photo_a_l_heure_de_paris():
    # 23:30 UTC le 9 décembre = 00:30 le 10 à Paris.
    assert photo_date(datetime(2026, 12, 9, 23, 30)) == "2026-12-10"


def test_une_offre_compte_dans_les_quatre_niveaux():
    rows = compute_rows([offre("A", salary=30000.0)], AS_OF, WINDOW_START)
    assert {(r["level"], r["romeCode"], r["departementCode"]) for r in rows} == {
        (LEVEL_NATIONAL, None, None),
        (LEVEL_ROME, "M1805", None),
        (LEVEL_DEPARTEMENT, None, "75"),
        (LEVEL_ROME_DEPARTEMENT, "M1805", "75"),
    }
    croisee = ligne(rows, LEVEL_ROME_DEPARTEMENT, "M1805", "75")
    assert croisee["romeLabel"] == "Libellé M1805"
    assert croisee["departementName"] == "Paris"
    assert croisee["salary"]["median"] == 30000


def test_compteurs_stock_nouvelles_fermees():
    rows = compute_rows(
        [
            offre("ancienne"),
            offre("nouvelle", first_seen=AS_OF),
            offre("fermee", status="closed", closed_at=AS_OF + timedelta(minutes=30),
                  created_days_ago=20, last_seen=AS_OF - timedelta(days=2)),
            offre("fermee_avant", status="closed", closed_at=WINDOW_START - timedelta(hours=1)),
        ],
        AS_OF,
        WINDOW_START,
    )
    national = ligne(rows, LEVEL_NATIONAL)
    assert (national["openOffers"], national["newOffers"], national["closedOffers"]) == (2, 1, 1)
    # Durée de vie : de la création à la dernière fois que l'API la montrait.
    assert national["lifetime"]["median"] == 18.0
    assert national["lifetime"]["sampleSize"] == 1


def test_age_des_offres_ouvertes_et_part_des_plus_de_30_jours():
    rows = compute_rows(
        [offre("A", created_days_ago=2), offre("B", created_days_ago=10), offre("C", created_days_ago=45),
         offre("D", created_days_ago=60)],
        AS_OF,
        WINDOW_START,
    )
    age = ligne(rows, LEVEL_NATIONAL)["age"]
    assert age["sampleSize"] == 4
    assert age["median"] == 27.5
    assert age["over30DaysShare"] == 0.5


def test_salaires_des_seules_offres_ouvertes_exploitables():
    rows = compute_rows(
        [offre("A", salary=30000.0), offre("B", salary=40000.0), offre("C"),
         offre("D", status="closed", salary=90000.0, closed_at=AS_OF + timedelta(hours=1))],
        AS_OF,
        WINDOW_START,
    )
    salary = ligne(rows, LEVEL_NATIONAL)["salary"]
    assert salary == {"sampleSize": 2, "median": 35000, "q1": 32500, "q3": 37500}


def test_metier_ou_departement_inconnu_range_a_part():
    rows = compute_rows([offre("A", rome=None, dep=None)], AS_OF, WINDOW_START)
    assert ligne(rows, LEVEL_ROME, UNKNOWN)["romeLabel"] is None
    assert ligne(rows, LEVEL_DEPARTEMENT, None, UNKNOWN)["departementName"] is None
    assert ligne(rows, LEVEL_NATIONAL)["openOffers"] == 1


@pytest.fixture
def base_avec_balayage(db):
    db.ingestion_runs.insert_one({"_id": "scan-1", "kind": "full_scan", "startedAt": AS_OF, "complete": False})
    db.offers.insert_many([offre("A", salary=30000.0), offre("B", dep="13")])
    return db


def test_ecrit_la_photo_du_jour_et_journalise(base_avec_balayage):
    db = base_avec_balayage
    now = AS_OF + timedelta(hours=1)
    summary = compute_market_stats(db, now)
    assert summary["date"] == "2026-12-09"
    assert summary["openOffers"] == 2
    assert summary["scanComplete"] is False
    national = db[COLLECTION].find_one({"level": LEVEL_NATIONAL})
    assert national["_id"] == "2026-12-09|national|*|*"
    assert national["windowStart"] == now - DEFAULT_WINDOW
    assert national["scanComplete"] is False
    assert db[COLLECTION].count_documents({}) == 1 + 1 + 2 + 2
    run = db.ingestion_runs.find_one({"kind": "market_stats"})
    assert run["rows"] == 6 and "finishedAt" in run


def test_relancer_le_meme_jour_remplace_la_photo(base_avec_balayage):
    db = base_avec_balayage
    compute_market_stats(db, AS_OF + timedelta(hours=1))
    db.offers.delete_one({"_id": "B"})
    compute_market_stats(db, AS_OF + timedelta(hours=2))
    assert db[COLLECTION].count_documents({}) == 4
    assert db[COLLECTION].find_one({"level": LEVEL_NATIONAL})["openOffers"] == 1


def test_la_fenetre_part_de_la_photo_precedente(base_avec_balayage):
    db = base_avec_balayage
    first = AS_OF + timedelta(hours=1)
    compute_market_stats(db, first)
    next_scan = AS_OF + timedelta(days=2)
    db.ingestion_runs.insert_one({"_id": "scan-2", "kind": "full_scan", "startedAt": next_scan, "complete": True})
    compute_market_stats(db, next_scan + timedelta(hours=1))
    national = db[COLLECTION].find_one({"level": LEVEL_NATIONAL, "date": "2026-12-11"})
    assert national["windowStart"] == first
    assert national["scanComplete"] is True


def test_sans_balayage_rien_a_photographier(db):
    with pytest.raises(RuntimeError):
        compute_market_stats(db, AS_OF)


def test_les_offres_des_autres_sources_ne_comptent_pas(base_avec_balayage):
    db = base_avec_balayage
    db.offers.insert_one(offre("adzuna-1") | {"source": "adzuna"})
    db.offers.insert_one(offre("FT9") | {"source": "france_travail"})
    summary = compute_market_stats(db, AS_OF + timedelta(hours=1))
    assert summary["openOffers"] == 3
