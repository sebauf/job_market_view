import json
from datetime import timedelta
from pathlib import Path

import pytest

from src.collect.store import save_offers
from src.refine.normalize import NORMALIZATION_VERSION, normalize_offer, normalize_offers

FIXTURE = Path(__file__).parent / "fixtures" / "offres_normalisation.json"


@pytest.fixture
def offers():
    """Offres aux formes relevées sur l'API en novembre 2026, anonymisées (ni entreprise, ni contact, ni description)."""
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def _by_id(offers, offer_id):
    return next(offer for offer in offers if offer["id"] == offer_id)


def test_offre_interim_horaire_normalisee(offers):
    normalized = normalize_offer(_by_id(offers, "TEST001"))
    assert normalized["location"]["departementCode"] == "76"
    assert normalized["contract"]["category"] == "interim"
    assert normalized["contract"]["durationDays"] == 91
    assert normalized["workingTime"]["fullTime"] is True
    assert normalized["salary"]["annualMin"] == 22750.0
    assert normalized["comparableSalary"] == {"min": 22750.0, "max": 22750.0, "mid": 22750.0}


def test_offre_regionale_a_temps_partiel(offers):
    normalized = normalize_offer(_by_id(offers, "TEST003"))
    assert (normalized["location"]["level"], normalized["location"]["regionCode"]) == ("region", "11")
    assert normalized["salary"]["fullTimeAnnualMin"] == 21000.0


def test_apprenti_a_l_etranger_sans_salaire(offers):
    normalized = normalize_offer(_by_id(offers, "TEST005"))
    assert normalized["location"]["level"] == "foreign"
    assert normalized["contract"]["workStudy"] is True
    assert normalized["salary"]["status"] == "absent"
    assert normalized["comparableSalary"] is None


def test_offre_reduite_a_son_identifiant_ne_leve_pas():
    normalized = normalize_offer({"id": "X"})
    assert normalized["location"]["level"] == "unknown"
    assert normalized["contract"]["category"] == "unknown"
    assert normalized["salary"]["status"] == "absent"


def test_alternance_exclue_du_salaire_comparable_et_ecole_intermediaire():
    payload = {
        "dateCreation": "2026-11-02T08:00:00.000Z",
        "typeContrat": "CDD",
        "alternance": True,
        "codeNAF": "85.59A",
        "salaire": {"libelle": "Mensuel de 1100.0 Euros"},
        "dureeTravailLibelle": "35H/semaine",
        "dureeTravailLibelleConverti": "Temps plein",
    }
    normalized = normalize_offer(payload)
    assert normalized["salary"]["flags"] == ["work_study"]
    assert normalized["comparableSalary"] is None
    assert normalized["company"]["intermediary"] is True


@pytest.mark.parametrize(("date_creation", "flags"), [("2026-11-02T08:00:00.000Z", []), ("2026-12-05T08:00:00.000Z", ["below_minimum_wage"])])
def test_smic_de_la_date_de_creation(date_creation, flags):
    """11,70 € : au-dessus de 95 % du SMIC de juin 2026 (12,31 €), en dessous de celui de décembre (12,51 €)."""
    payload = {
        "dateCreation": date_creation,
        "salaire": {"libelle": "Horaire de 11.70 Euros"},
        "dureeTravailLibelle": "35H/semaine",
        "dureeTravailLibelleConverti": "Temps plein",
    }
    assert normalize_offer(payload)["salary"]["flags"] == flags


def test_smic_de_mayotte_selon_le_lieu():
    payload = {
        "dateCreation": "2026-12-05T08:00:00.000Z",
        "lieuTravail": {"libelle": "976 - Mamoudzou", "commune": "97611"},
        "salaire": {"libelle": "Horaire de 9.71 Euros"},
        "dureeTravailLibelle": "35H/semaine",
        "dureeTravailLibelleConverti": "Temps plein",
    }
    normalized = normalize_offer(payload)
    assert normalized["location"]["departementCode"] == "976"
    assert normalized["salary"]["flags"] == []


class TestPassage:
    def test_normalise_toutes_les_offres_et_journalise(self, db, now, offers):
        save_offers(db, offers, "scan-1", now)
        summary = normalize_offers(db, now)
        assert summary["processed"] == 5
        assert summary["salaryStatuses"] == {"parsed": 3, "absent": 2}
        stored = db.offers.find_one({"_id": "TEST002"})["normalized"]
        assert stored["version"] == NORMALIZATION_VERSION
        assert stored["sourceActualisation"] == "2026-10-29T12:43:08.594Z"
        assert stored["salary"]["monthsPerYear"] == 13.0
        run = db.ingestion_runs.find_one({"kind": "normalize"})
        assert run["processed"] == 5 and "finishedAt" in run
        assert sum(run["companyStatuses"].values()) == 5
        assert stored["company"]["status"] in {"named", "anonymous", "partner_unnamed"}

    def test_second_passage_ne_refait_rien(self, db, now, offers):
        save_offers(db, offers, "scan-1", now)
        normalize_offers(db, now)
        assert normalize_offers(db, now + timedelta(hours=1))["processed"] == 0

    def test_offre_actualisee_renormalisee(self, db, now, offers):
        save_offers(db, offers, "scan-1", now)
        normalize_offers(db, now)
        updated = _by_id(offers, "TEST001") | {
            "dateActualisation": "2026-11-20T10:00:00.000Z",
            "salaire": {"libelle": "Horaire de 13.0 Euros"},
        }
        save_offers(db, [updated], "scan-2", now + timedelta(days=1))
        assert normalize_offers(db, now + timedelta(days=1))["processed"] == 1
        assert db.offers.find_one({"_id": "TEST001"})["normalized"]["salary"]["min"] == 13.0

    def test_nouvelle_version_des_regles_recalcule_tout(self, db, now, offers):
        save_offers(db, offers, "scan-1", now)
        normalize_offers(db, now)
        db.offers.update_one({"_id": "TEST004"}, {"$set": {"status": "closed"}})
        assert normalize_offers(db, now + timedelta(days=1), NORMALIZATION_VERSION + 1)["processed"] == 5

    def test_le_balayage_ne_touche_pas_a_la_normalisation(self, db, now, offers):
        save_offers(db, offers, "scan-1", now)
        normalize_offers(db, now)
        save_offers(db, offers, "scan-2", now + timedelta(days=1))
        assert db.offers.find_one({"_id": "TEST001"})["normalized"]["version"] == NORMALIZATION_VERSION
