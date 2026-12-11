from datetime import datetime, timedelta

import pytest
import requests

from src.aggregate.market_stats import COLLECTION as DAILY_STATS
from src.collect.hiring_companies import (
    COLLECTION,
    COUNT_PATH,
    MIN_OPEN_OFFERS,
    REFRESH_DAYS,
    STATUS_OK,
    STATUS_PENDING,
    STATUS_REJECTED,
    companies_count,
    publisher_counts,
    refresh_hiring_companies,
    request_params,
)
from src.france_travail.errors import ApiUnavailableError

NOW = datetime(2026, 12, 11, 4, 0, 0)


def http_error(status):
    response = requests.Response()
    response.status_code = status
    return requests.HTTPError(str(status), response=response)


class FakeHiringApi:
    """Nombre d'entreprises par (département, ROME) ; un couple absent en compte 0."""

    def __init__(self, counts=None, failing=None):
        self.counts = counts or {}
        self.failing = failing or {}
        self.calls = []

    def get_json(self, path, params):
        departement = params.get("department_number") or params.get("department")
        key = (departement, params["rome"])
        self.calls.append((path, key))
        if key in self.failing:
            raise self.failing[key]
        return {"hits": self.counts.get(key, 0), "params": {}, "resolved_params": {}}


def offer(rome, departement, key, intermediary=False, status="open"):
    return {
        "status": status,
        "payload": {"romeCode": rome},
        "normalized": {
            "location": {"departementCode": departement},
            "company": {"key": key, "intermediary": intermediary},
        },
    }


def add_daily(db, date, *cells):
    db[DAILY_STATS].insert_many([
        {"date": date, "level": "rome_departement", "romeCode": rome, "departementCode": departement, "openOffers": count}
        for departement, rome, count in cells
    ])


class TestFonctionsPures:
    def test_departement_par_numero_et_corse_par_nom(self):
        assert request_params("07", "M1805") == {"rome": "M1805", "department_number": "7"}
        assert request_params("974", "M1805") == {"rome": "M1805", "department_number": "974"}
        assert request_params("2A", "M1805") == {"rome": "M1805", "department": "Corse-du-Sud"}

    @pytest.mark.parametrize("response, expected", [
        ({"hits": 151}, 151),
        ({"hits": 0}, 0),
        ({"hits": None}, None),
        ({"hits": True}, None),
        ({"hits": -1}, None),
        (None, None),
    ])
    def test_nombre_d_entreprises(self, response, expected):
        assert companies_count(response) == expected

    def test_employeurs_distincts_sans_intermediaire_ni_anonyme(self):
        offers = [
            offer("M1805", "75", "acme"),
            offer("M1805", "75", "acme"),
            offer("M1805", "75", "globex"),
            offer("M1805", "75", "adecco", intermediary=True),
            offer("M1805", "75", None),
            offer("M1805", "69", "acme"),
            offer(None, "75", "initech"),
        ]
        assert publisher_counts(offers) == {("75", "M1805"): 2, ("69", "M1805"): 1}


class TestCollecte:
    def test_ne_retient_que_les_couples_assez_fournis_de_la_derniere_photographie(self, db):
        add_daily(db, "2026-12-09", ("69", "M1805", 500))
        add_daily(db, "2026-12-10", ("75", "M1805", MIN_OPEN_OFFERS), ("69", "M1805", MIN_OPEN_OFFERS - 1), ("unknown", "M1805", 900))
        db.offers.insert_many([offer("M1805", "75", "acme"), offer("M1805", "75", "old", status="closed")])
        api = FakeHiringApi({("75", "M1805"): 151})

        summary = refresh_hiring_companies(db, api, NOW)

        assert api.calls == [(COUNT_PATH, ("75", "M1805"))]
        stored = db[COLLECTION].find_one({"_id": "75|M1805"})
        assert stored | {"_id": None} == {
            "_id": None,
            "departementCode": "75",
            "departementName": "Paris",
            "romeCode": "M1805",
            "openOffers": MIN_OPEN_OFFERS,
            "publishers": 1,
            "publishersAt": NOW,
            "status": STATUS_OK,
            "companies": 151,
            "fetchedAt": NOW,
        }
        assert summary == {"eligible": 1, STATUS_OK: 1, STATUS_REJECTED: 0, "failed": 0, "remaining": 0}

    def test_relit_un_compte_une_fois_par_mois_mais_nos_chiffres_chaque_nuit(self, db):
        add_daily(db, "2026-12-10", ("75", "M1805", 40))
        refresh_hiring_companies(db, FakeHiringApi({("75", "M1805"): 10}), NOW)
        db.offers.insert_one(offer("M1805", "75", "acme"))

        later = NOW + timedelta(days=REFRESH_DAYS - 1)
        api = FakeHiringApi({("75", "M1805"): 99})
        refresh_hiring_companies(db, api, later)
        assert api.calls == []
        assert db[COLLECTION].find_one({"_id": "75|M1805"})["companies"] == 10
        assert db[COLLECTION].find_one({"_id": "75|M1805"})["publishers"] == 1

        refresh_hiring_companies(db, api, NOW + timedelta(days=REFRESH_DAYS + 1))
        assert db[COLLECTION].find_one({"_id": "75|M1805"})["companies"] == 99

    def test_un_lot_par_nuit_jamais_lus_d_abord(self, db):
        add_daily(db, "2026-12-10", ("75", "M1805", 40), ("69", "M1805", 40), ("13", "M1805", 40))

        summary = refresh_hiring_companies(db, FakeHiringApi(), NOW, couples_per_run=2)

        assert summary["remaining"] == 1
        assert db[COLLECTION].count_documents({"status": STATUS_PENDING}) == 1

    def test_couple_refuse_et_panne_d_un_couple(self, db):
        add_daily(db, "2026-12-10", ("75", "M1805", 40), ("69", "M1805", 40))
        api = FakeHiringApi(failing={("75", "M1805"): http_error(422), ("69", "M1805"): ApiUnavailableError("panne")})

        summary = refresh_hiring_companies(db, api, NOW)

        assert summary[STATUS_REJECTED] == 1 and summary["failed"] == 1
        assert db[COLLECTION].find_one({"_id": "75|M1805"})["status"] == STATUS_REJECTED
        assert db[COLLECTION].find_one({"_id": "69|M1805"})["fetchedAt"] is None

    def test_reponse_sans_nombre_comptee_en_echec(self, db):
        add_daily(db, "2026-12-10", ("75", "M1805", 40))

        class NoHits(FakeHiringApi):
            def get_json(self, path, params):
                return {"items": []}

        assert refresh_hiring_companies(db, NoHits(), NOW)["failed"] == 1

    def test_sans_photographie_rien_n_est_lu(self, db):
        api = FakeHiringApi()
        assert refresh_hiring_companies(db, api, NOW)["eligible"] == 0
        assert api.calls == []
