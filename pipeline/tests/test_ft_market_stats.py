from datetime import datetime, timedelta

import pytest
import requests

from src.aggregate.market_stats import COLLECTION as DAILY_STATS
from src.collect.ft_market_stats import (
    COLLECTION,
    JOBSEEKERS_PATH,
    OFFERS_PATH,
    PROBE_DEPARTEMENT,
    PROBE_ROME,
    MissingPublicationDateError,
    build_series,
    couples_to_fetch,
    quarterly_values,
    OFFERS_FIELDS,
    refresh_market_stats,
    request_body,
    sync_couples,
)
from src.france_travail.errors import ApiUnavailableError

NOW = datetime(2026, 12, 11, 3, 0, 0)
VERSION = "2026-09-23T11:04:21.000+02:00"


def entry(nomenclature, period, value, period_type="TRIMESTRE"):
    """Élément de `listeValeursParPeriode` tel que l'API le rend (raccourci, sans les ventilations)."""
    return {
        "codeTypeTerritoire": "DEP",
        "codeTerritoire": "75",
        "codeTypeActivite": "ROME",
        "codeActivite": "M1805",
        "codeNomenclature": nomenclature,
        "codeTypePeriode": period_type,
        "codePeriode": period,
        "valeurPrincipaleNombre": value,
        "valeurSecondairePourcentage": 0.0,
        "listeValeurParCaract": [{"codeTypeCaract": "TYPECTR", "codeCaract": "CDI", "nombre": 30}],
    }


def offers_response(*entries, version=VERSION):
    body = {"datMaj": version, "codeIndicateur": "OFF_1", "codeFamille": "OFFRES"}
    return body | ({"listeValeursParPeriode": list(entries)} if entries else {})


def jobseekers_response(*entries, version=VERSION):
    body = {"datMaj": version, "codeIndicateur": "DE_1", "codeFamille": "DEMANDEURS"}
    return body | ({"listeValeursParPeriode": list(entries)} if entries else {})


PARIS_OFFERS = offers_response(
    entry("PE", "2026T2", 30),
    entry("TOFF", "2026T2", 2440),
    entry("PE-CUMUL12MOIS", "2026T2", 170),
    entry("TOFF-CUMUL12MOIS", "2026T2", 9000),
    entry("TOFF", "2026T1", 2100),
)
PARIS_JOBSEEKERS = jobseekers_response(
    entry("A", "2026T2", 260),
    entry("ABC", "2026T2", 370),
    entry("ABCDE", "2026T2", 450),
    entry("ABC", "2026T1", 350),
)


def not_found():
    response = requests.Response()
    response.status_code = 404
    return requests.HTTPError("404", response=response)


class FakeMarketApi:
    """Réponses par (chemin, département, ROME) ; un couple absent rend une réponse vide."""

    def __init__(self, responses=None, version=VERSION, failing=None):
        self.responses = responses or {}
        self.version = version
        self.failing = failing or {}
        self.calls = []

    def post_json(self, path, body):
        key = (path, body["codeTerritoire"], body["codeActivite"])
        self.calls.append(key)
        if (body["codeTerritoire"], body["codeActivite"]) in self.failing:
            raise self.failing[(body["codeTerritoire"], body["codeActivite"])]
        if key in self.responses:
            return self.responses[key]
        empty = offers_response if path == OFFERS_PATH else jobseekers_response
        return empty(version=self.version)


def paris_api(**kwargs):
    return FakeMarketApi(
        {(OFFERS_PATH, "75", "M1805"): PARIS_OFFERS, (JOBSEEKERS_PATH, "75", "M1805"): PARIS_JOBSEEKERS},
        **kwargs,
    )


def add_daily_cells(db, *couples):
    db[DAILY_STATS].insert_many([
        {"date": "2026-12-10", "level": "rome_departement", "romeCode": rome, "departementCode": departement}
        for departement, rome in couples
    ])


class TestLectureDesReponses:
    def test_corps_d_un_appel(self):
        assert request_body("75", "M1805", "ORIGINEOFF") == {
            "codeTypeTerritoire": "DEP",
            "codeTerritoire": "75",
            "codeTypeActivite": "ROME",
            "codeActivite": "M1805",
            "codeTypePeriode": "TRIMESTRE",
            "codeTypeNomenclature": "ORIGINEOFF",
        }

    def test_garde_les_nomenclatures_utiles_des_trimestres(self):
        response = offers_response(entry("TOFF", "2026T2", 2440), entry("XXX", "2026T2", 1), entry("TOFF", "2025", 9, "ANNEE"))
        assert quarterly_values(response, OFFERS_FIELDS) == {"2026T2": {"offersAll": 2440}}

    def test_reponse_vide_sans_liste(self):
        assert quarterly_values(offers_response(), OFFERS_FIELDS) == {}
        assert quarterly_values(None, OFFERS_FIELDS) == {}

    def test_serie_par_trimestre_avec_les_deux_indicateurs(self):
        series = build_series(PARIS_OFFERS, PARIS_JOBSEEKERS)
        assert [row["period"] for row in series] == ["2026T1", "2026T2"]
        assert series[1] == {
            "period": "2026T2",
            "offersFt": 30,
            "offersAll": 2440,
            "offersFt12m": 170,
            "offersAll12m": 9000,
            "jobseekersA": 260,
            "jobseekersAbc": 370,
        }
        assert series[0]["offersFt"] is None and series[0]["jobseekersAbc"] == 350

    def test_trimestres_tries_dans_l_ordre_chronologique(self):
        response = offers_response(entry("TOFF", "2021T4", 1), entry("TOFF", "2022T1", 2), entry("TOFF", "2021T10", 3))
        assert [row["period"] for row in build_series(response, None)][:2] == ["2021T4", "2021T10"]


class TestCouples:
    def test_ajoute_les_couples_vus_sans_les_inconnus(self, db):
        add_daily_cells(db, ("75", "M1805"), ("75", "M1805"), ("13", "K2304"), ("unknown", "M1805"), ("75", "unknown"))
        assert sync_couples(db) == 2
        assert db[COLLECTION].find_one({"_id": "13|K2304"}) == {
            "_id": "13|K2304", "departementCode": "13", "departementName": "Bouches-du-Rhône",
            "romeCode": "K2304", "status": "pending",
        }

    def test_ne_touche_pas_aux_couples_deja_lus(self, db):
        add_daily_cells(db, ("75", "M1805"))
        db[COLLECTION].insert_one({"_id": "75|M1805", "status": "ok", "sourceVersion": VERSION})
        assert sync_couples(db) == 0
        assert db[COLLECTION].find_one({"_id": "75|M1805"})["status"] == "ok"

    def test_jamais_lus_puis_les_plus_anciens_et_pas_ceux_de_la_publication_courante(self, db):
        db[COLLECTION].insert_many([
            {"_id": "01|A1101", "sourceVersion": "ancienne", "fetchedAt": NOW - timedelta(days=1)},
            {"_id": "02|A1101", "sourceVersion": "ancienne", "fetchedAt": NOW - timedelta(days=90)},
            {"_id": "03|A1101"},
            {"_id": "04|A1101", "sourceVersion": VERSION, "fetchedAt": NOW - timedelta(days=200)},
        ])
        assert [couple["_id"] for couple in couples_to_fetch(db, VERSION, 10)] == ["03|A1101", "02|A1101", "01|A1101"]
        assert couples_to_fetch(db, VERSION, 0) == []


class TestRecopie:
    def test_lit_les_couples_et_ecrit_la_serie_et_le_dernier_trimestre(self, db):
        add_daily_cells(db, ("75", "M1805"), ("48", "A1101"))
        summary = refresh_market_stats(db, paris_api(), NOW)
        assert summary == {
            "version": VERSION, "added": 2, "ok": 1, "empty": 1, "unknown_code": 0, "failed": 0, "remaining": 0,
        }
        paris = db[COLLECTION].find_one({"_id": "75|M1805"})
        assert paris["status"] == "ok"
        assert paris["latestPeriod"] == "2026T2"
        assert paris["latest"]["offersAll"] == 2440 and paris["latest"]["jobseekersAbc"] == 370
        assert paris["sourceVersion"] == VERSION and paris["fetchedAt"] == NOW
        lozere = db[COLLECTION].find_one({"_id": "48|A1101"})
        assert lozere["status"] == "empty" and lozere["series"] == [] and lozere["latest"] is None

    def test_appel_temoin_puis_deux_indicateurs_par_couple(self, db):
        add_daily_cells(db, ("13", "K2304"))
        api = paris_api()
        refresh_market_stats(db, api, NOW)
        assert api.calls == [
            (OFFERS_PATH, PROBE_DEPARTEMENT, PROBE_ROME),
            (OFFERS_PATH, "13", "K2304"),
            (JOBSEEKERS_PATH, "13", "K2304"),
        ]

    def test_rien_a_relire_tant_que_la_publication_ne_change_pas(self, db):
        add_daily_cells(db, ("75", "M1805"))
        refresh_market_stats(db, paris_api(), NOW)
        api = paris_api()
        assert refresh_market_stats(db, api, NOW + timedelta(days=1))["ok"] == 0
        assert len(api.calls) == 1
        republished = paris_api()
        republished.responses[(OFFERS_PATH, "75", "M1805")] = PARIS_OFFERS | {"datMaj": "2026-12-20T10:00:00.000+01:00"}
        assert refresh_market_stats(db, republished, NOW + timedelta(days=2))["ok"] == 1

    def test_un_lot_par_nuit(self, db):
        add_daily_cells(db, *[(f"{index:02d}", "A1101") for index in range(1, 6)])
        summary = refresh_market_stats(db, paris_api(), NOW, couples_per_run=2)
        assert summary["empty"] == 2 and summary["remaining"] == 3

    def test_code_inconnu_et_panne_d_un_couple(self, db):
        add_daily_cells(db, ("75", "Z9999"), ("13", "K2304"))
        api = paris_api(failing={("75", "Z9999"): not_found(), ("13", "K2304"): ApiUnavailableError("503")})
        summary = refresh_market_stats(db, api, NOW)
        assert (summary["unknown_code"], summary["failed"], summary["remaining"]) == (1, 1, 1)
        assert db[COLLECTION].find_one({"_id": "75|Z9999"})["status"] == "unknown_code"
        assert "sourceVersion" not in db[COLLECTION].find_one({"_id": "13|K2304"})

    def test_sans_date_de_publication_rien_n_est_lu(self, db):
        add_daily_cells(db, ("75", "M1805"))
        api = FakeMarketApi({(OFFERS_PATH, PROBE_DEPARTEMENT, PROBE_ROME): {"codeIndicateur": "OFF_1"}})
        with pytest.raises(MissingPublicationDateError):
            refresh_market_stats(db, api, NOW)
        assert db[COLLECTION].count_documents({}) == 0
