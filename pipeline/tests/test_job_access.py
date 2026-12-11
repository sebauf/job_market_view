from datetime import datetime

import pytest
import requests

from src.aggregate.market_stats import COLLECTION as DAILY_STATS
from src.collect.job_access import (
    ACCESS_PATH,
    COLLECTION,
    ProbeFailedError,
    access_body,
    access_series,
    refresh_job_access,
)
from src.france_travail.errors import ApiUnavailableError

NOW = datetime(2026, 12, 11, 3, 0, 0)
VERSION = "2026-10-15T10:00:00.000+02:00"


def entry(code, period, count=None, rate=None, rate_field="valeurPrincipaleTaux", period_type="TRIMESTRE"):
    """Élément de `listeValeursParPeriode` selon le schéma `ValeursParPeriode` de la spécification."""
    item = {
        "codeTypeTerritoire": "DEP",
        "codeTerritoire": "75",
        "codeTypeActivite": "ROME",
        "codeActivite": "M1805",
        "codeNomenclature": code,
        "libNomenclature": "Emploi > 1 mois" if code == "SUP1M" else code,
        "codeTypePeriode": period_type,
        "codePeriode": period,
    }
    if count is not None:
        item["valeurPrincipaleNombre"] = count
    if rate is not None:
        item[rate_field] = rate
    return item


def response(*entries, version=VERSION):
    return {"datMaj": version, "codeIndicateur": "ACC_1"} | ({"listeValeursParPeriode": list(entries)} if entries else {})


def http_error(status):
    error_response = requests.Response()
    error_response.status_code = status
    return requests.HTTPError(str(status), response=error_response)


class FakeAccessApi:
    """Réponses par (département, ROME, type de période) ; erreurs par type de période ou par couple."""

    def __init__(self, responses=None, failing_periods=None, failing_couples=None):
        self.responses = responses or {}
        self.failing_periods = failing_periods or {}
        self.failing_couples = failing_couples or {}
        self.calls = []

    def post_json(self, path, body):
        key = (body["codeTerritoire"], body["codeActivite"], body["codeTypePeriode"])
        self.calls.append((path, key))
        if body["codeTypePeriode"] in self.failing_periods:
            raise self.failing_periods[body["codeTypePeriode"]]
        if key[:2] in self.failing_couples:
            raise self.failing_couples[key[:2]]
        return self.responses.get(key, response())


PARIS = response(
    entry("SUP1M", "2025T4", count=120, rate=49.3),
    entry("DURABLE", "2025T4", count=60, rate=24.0, rate_field="valeurSecondairePourcentage"),
    entry("SUP1M", "2025T3", count=100, rate=45.0),
)


def add_daily_cells(db, *couples):
    db[DAILY_STATS].insert_many([
        {"date": "2026-12-10", "level": "rome_departement", "romeCode": rome, "departementCode": departement}
        for departement, rome in couples
    ])


class TestLecture:
    def test_corps_d_un_appel(self):
        assert access_body("75", "M1805", "ANNEE") == {
            "codeTypeTerritoire": "DEP",
            "codeTerritoire": "75",
            "codeTypeActivite": "ROME",
            "codeActivite": "M1805",
            "codeTypePeriode": "ANNEE",
            "codeTypeNomenclature": "DUREEEMP",
        }

    def test_serie_par_periode_et_par_duree_avec_le_champ_du_taux(self):
        series = access_series(PARIS, "TRIMESTRE")
        assert [row["period"] for row in series] == ["2025T3", "2025T4"]
        assert series[1]["durations"] == {
            "SUP1M": {"label": "Emploi > 1 mois", "count": 120, "rate": 49.3, "rateField": "valeurPrincipaleTaux"},
            "DURABLE": {"label": "DURABLE", "count": 60, "rate": 24.0, "rateField": "valeurSecondairePourcentage"},
        }

    def test_ignore_les_autres_periodes_et_les_lignes_sans_valeur(self):
        body = response(entry("SUP1M", "2025", count=5, period_type="ANNEE"), entry("SUP1M", "2025T4"))
        assert access_series(body, "TRIMESTRE") == []
        assert access_series(body, "ANNEE") == [
            {"period": "2025", "durations": {"SUP1M": {"label": "Emploi > 1 mois", "count": 5, "rate": None, "rateField": None}}}
        ]
        assert access_series(None, "TRIMESTRE") == []


class TestCollecte:
    def test_lit_les_couples_avec_le_type_de_periode_du_temoin(self, db):
        add_daily_cells(db, ("75", "M1805"), ("48", "A1101"))
        api = FakeAccessApi({("75", "M1805", "TRIMESTRE"): PARIS})

        summary = refresh_job_access(db, api, NOW)

        stored = db[COLLECTION].find_one({"_id": "75|M1805"})
        assert stored["latestPeriod"] == "2025T4"
        assert stored["latest"]["durations"]["SUP1M"]["rate"] == 49.3
        assert stored["periodType"] == "TRIMESTRE"
        assert db[COLLECTION].find_one({"_id": "48|A1101"})["status"] == "empty"
        assert summary["rateFields"] == {"valeurPrincipaleTaux": 1, "valeurSecondairePourcentage": 1}
        assert summary["remaining"] == 0
        assert all(path == ACCESS_PATH for path, _ in api.calls)

    def test_passe_a_l_annee_si_le_trimestre_est_refuse(self, db):
        add_daily_cells(db, ("75", "M1805"))
        annual = response(entry("SUP1M", "2025", count=500, rate=52.0, period_type="ANNEE"))
        api = FakeAccessApi({("75", "M1805", "ANNEE"): annual}, failing_periods={"TRIMESTRE": http_error(400)})

        summary = refresh_job_access(db, api, NOW)

        assert summary["periodType"] == "ANNEE"
        assert db[COLLECTION].find_one({"_id": "75|M1805"})["latestPeriod"] == "2025"

    def test_temoin_sans_resultat_rien_n_est_lu(self, db):
        add_daily_cells(db, ("75", "M1805"))
        api = FakeAccessApi(failing_periods={"TRIMESTRE": http_error(400), "ANNEE": http_error(500)})

        with pytest.raises(ProbeFailedError, match="TRIMESTRE : HTTP 400 ; ANNEE : HTTP 500"):
            refresh_job_access(db, api, NOW)
        assert db[COLLECTION].count_documents({}) == 0

    def test_rien_a_relire_tant_que_la_publication_ne_change_pas(self, db):
        add_daily_cells(db, ("75", "M1805"))
        api = FakeAccessApi({("75", "M1805", "TRIMESTRE"): PARIS})
        refresh_job_access(db, api, NOW)
        calls = len(api.calls)

        refresh_job_access(db, api, NOW)

        assert len(api.calls) == calls + 1  # l'appel témoin seul

    def test_panne_et_code_inconnu_d_un_couple(self, db):
        add_daily_cells(db, ("75", "M1805"), ("13", "Z9999"), ("69", "M1805"))
        api = FakeAccessApi(
            {("75", "M1805", "TRIMESTRE"): PARIS},
            failing_couples={("13", "Z9999"): http_error(404), ("69", "M1805"): ApiUnavailableError("panne")},
        )

        summary = refresh_job_access(db, api, NOW)

        assert summary["unknown_code"] == 1 and summary["failed"] == 1
        assert summary["remaining"] == 1
