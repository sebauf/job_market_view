from datetime import datetime, timedelta

import pytest
import requests

from src.collect.rome_job_sheets import (
    COLLECTION,
    MIN_EXPECTED_SHEETS,
    SHEETS_PATH,
    SUMMARY_FIELDS,
    IncompleteSheetsError,
    build_details,
    build_summaries,
    build_summary,
    clean_text,
    codes_to_detail,
    refresh_sheets,
)
from src.france_travail.errors import ApiUnavailableError

NOW = datetime(2026, 12, 11, 2, 0, 0)

# Élément de la liste `/metier` tel que l'API le rend (champs acceptés, raccourci).
M1805_SUMMARY = {
    "code": "M1805",
    "libelle": "Développeur / Développeuse informatique",
    "definition": "Le Développeur informatique conçoit des systèmes.\\nConçoit et développe des applications.",
    "accesEmploi": "Accessible avec un niveau Bac + 2 à Bac + 5  en informatique. \\nÉgalement avec un titre professionnel.",
    "emploiCadre": True,
    "emploiReglemente": False,
    "transitionEcologique": False,
    "transitionNumerique": True,
    "transitionDemographique": False,
    "appellations": [{"libelle": "Développeur / Développeuse IOT"}, {"libelle": "  "}],
}

# Réponse de `/metier/M1805`, réduite aux champs que la liste refuse.
M1805_DETAIL = {
    "code": "M1805",
    "obsolete": False,
    "competencesMobiliseesPrincipales": [
        {"type": "COMPETENCE-DETAILLEE", "code": "109846", "libelle": "Concevoir une application web"},
        {"type": "SAVOIR", "libelle": None},
    ],
    "contextesTravail": [{"categorie": "CONDITIONS_TRAVAIL", "code": "300799", "libelle": "Possibilité de télétravail"}],
    "centresInterets": [{"code": "6", "libelle": "J'ai le souci du détail"}],
    "themes": [{"code": "16", "libelle": "Métiers de l'ingénierie"}],
}


def many_summaries(count, first=0):
    return [{"code": f"A{index:04d}", "libelle": f"Métier {index}"} for index in range(first, first + count)]


class FakeRomeApi:
    """Liste rendue par `/metier`, détail par code ; un code de `failing` lève l'erreur donnée."""

    def __init__(self, listing, details=None, failing=None):
        self.listing = listing
        self.details = details or {}
        self.failing = failing or {}
        self.calls = []

    def get_json(self, path, params):
        self.calls.append((path, params))
        if path == SHEETS_PATH:
            return self.listing
        code = path.rsplit("/", 1)[1]
        if code in self.failing:
            raise self.failing[code]
        return self.details.get(code, {"code": code})


class TestResume:
    def test_champs_de_la_liste_traduits(self):
        assert build_summary(M1805_SUMMARY) == {
            "code": "M1805",
            "label": "Développeur / Développeuse informatique",
            "definition": "Le Développeur informatique conçoit des systèmes.\nConçoit et développe des applications.",
            "access": "Accessible avec un niveau Bac + 2 à Bac + 5 en informatique.\nÉgalement avec un titre professionnel.",
            "appellations": ["Développeur / Développeuse IOT"],
            "executive": True,
            "regulated": False,
            "transitions": {"ecological": False, "digital": True, "demographic": False},
        }

    def test_champs_absents_donnent_des_valeurs_vides(self):
        summary = build_summary({"code": " k2304 "})
        assert summary["code"] == "K2304"
        assert summary["label"] == "K2304"
        assert summary["definition"] is None and summary["appellations"] == []
        assert summary["executive"] is False

    @pytest.mark.parametrize("code", [None, "", "M18", "Z1234", "M18050"])
    def test_code_invalide_ignore(self, code):
        assert build_summary({"code": code}) is None

    def test_texte_vide_devient_none(self):
        assert clean_text("  \\n ") is None
        assert clean_text(42) is None

    def test_doublons_et_elements_invalides_ecartes(self):
        summaries = build_summaries([M1805_SUMMARY, {"code": "M1805", "libelle": "Autre"}, "texte", {"code": "XX"}])
        assert [summary["code"] for summary in summaries] == ["M1805"]
        assert summaries[0]["label"] == "Autre"

    def test_reponse_qui_n_est_pas_une_liste(self):
        assert build_summaries(None) == []


class TestDetail:
    def test_champs_refuses_par_la_liste_lus_sur_la_fiche(self):
        assert build_details(M1805_DETAIL) == {
            "keySkills": [{"kind": "COMPETENCE-DETAILLEE", "label": "Concevoir une application web"}],
            "workContexts": [{"category": "CONDITIONS_TRAVAIL", "label": "Possibilité de télétravail"}],
            "interests": ["J'ai le souci du détail"],
            "themes": ["Métiers de l'ingénierie"],
            "obsolete": False,
        }

    def test_fiche_vide(self):
        assert build_details({}) == {"keySkills": [], "workContexts": [], "interests": [], "themes": [], "obsolete": False}


class TestRecopie:
    def test_liste_demandee_avec_les_seuls_champs_acceptes(self, db):
        api = FakeRomeApi(many_summaries(MIN_EXPECTED_SHEETS))
        refresh_sheets(db, api, NOW, details_per_run=0)
        assert api.calls == [(SHEETS_PATH, {"champs": SUMMARY_FIELDS})]

    def test_ecrit_les_resumes_et_retire_les_fiches_disparues(self, db):
        db[COLLECTION].insert_one({"_id": "N9999", "code": "N9999", "seenAt": NOW - timedelta(days=1)})
        summary = refresh_sheets(db, FakeRomeApi([M1805_SUMMARY, *many_summaries(MIN_EXPECTED_SHEETS)]), NOW, details_per_run=0)
        assert summary == {"sheets": MIN_EXPECTED_SHEETS + 1, "removed": 1, "detailed": 0, "failed": 0}
        assert db[COLLECTION].find_one({"_id": "M1805"})["access"].startswith("Accessible")
        assert db[COLLECTION].find_one({"_id": "N9999"}) is None

    def test_liste_tronquee_ne_touche_a_rien(self, db):
        db[COLLECTION].insert_one({"_id": "M1805", "code": "M1805", "seenAt": NOW})
        api = FakeRomeApi(many_summaries(MIN_EXPECTED_SHEETS - 1))
        with pytest.raises(IncompleteSheetsError, match="au moins attendues"):
            refresh_sheets(db, api, NOW + timedelta(days=1))
        assert db[COLLECTION].count_documents({}) == 1
        assert len(api.calls) == 1

    def test_detaille_un_lot_et_garde_le_detail_a_la_nuit_suivante(self, db):
        api = FakeRomeApi([M1805_SUMMARY, *many_summaries(MIN_EXPECTED_SHEETS)], details={"M1805": M1805_DETAIL})
        refresh_sheets(db, api, NOW, details_per_run=MIN_EXPECTED_SHEETS + 1)
        refresh_sheets(db, FakeRomeApi(api.listing), NOW + timedelta(days=1), details_per_run=0)
        stored = db[COLLECTION].find_one({"_id": "M1805"})
        assert stored["keySkills"][0]["label"] == "Concevoir une application web"
        assert stored["detailsSeenAt"] == NOW
        assert stored["seenAt"] == NOW + timedelta(days=1)


class TestOrdreDesDetails:
    def test_jamais_detaillees_d_abord_puis_les_plus_anciennes(self, db):
        db[COLLECTION].insert_many([
            {"_id": "A0001", "detailsSeenAt": NOW - timedelta(days=1)},
            {"_id": "A0002", "detailsSeenAt": NOW - timedelta(days=9)},
            {"_id": "A0003"},
        ])
        assert codes_to_detail(db, 2) == ["A0003", "A0002"]

    def test_un_lot_par_nuit(self, db):
        api = FakeRomeApi(many_summaries(MIN_EXPECTED_SHEETS))
        summary = refresh_sheets(db, api, NOW, details_per_run=10)
        assert summary["detailed"] == 10
        assert db[COLLECTION].count_documents({"detailsSeenAt": NOW}) == 10

    def test_fiche_en_echec_passee_et_retentee_au_lot_suivant(self, db):
        failing = {"A0000": requests.HTTPError("404"), "A0001": ApiUnavailableError("503")}
        api = FakeRomeApi(many_summaries(MIN_EXPECTED_SHEETS), failing=failing)
        summary = refresh_sheets(db, api, NOW, details_per_run=3)
        assert (summary["detailed"], summary["failed"]) == (1, 2)
        assert codes_to_detail(db, 2) == ["A0000", "A0001"]
