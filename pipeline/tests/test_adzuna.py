"""Collecte Adzuna : traduction des annonces, arrêt sur les annonces déjà vues, fermeture supposée."""
from datetime import datetime

import pytest

from src.adzuna.client import AdzunaPage
from src.adzuna.translate import ASSUMED_LIFETIME, plain_text, salary_label, to_partner_offer, work_place
from src.collect.adzuna_offers import collect_adzuna
from src.refine.normalize import normalize_offer
from src.sources import ADZUNA


def make_ad(ad_id: str = "4950123456", **extra) -> dict:
    ad = {
        "id": ad_id,
        "title": "Développeur <strong>Java</strong> H/F",
        "description": "Nous recherchons &amp; recrutons…",
        "created": "2026-12-16T10:22:31Z",
        "redirect_url": "https://www.adzuna.fr/land/ad/4950123456",
        "company": {"display_name": "Synergie"},
        "location": {"display_name": "Nanterre, Hauts-de-Seine", "area": ["France", "Ile-de-France", "Hauts-de-Seine", "Nanterre"]},
        "latitude": 48.89,
        "longitude": 2.2,
        "category": {"label": "Emplois Informatique", "tag": "it-jobs"},
        "contract_type": "permanent",
        "contract_time": "full_time",
        "salary_min": 40000,
        "salary_max": 48000,
        "salary_is_predicted": "0",
    }
    ad.update(extra)
    return ad


def test_une_annonce_devient_une_offre_au_format_france_travail():
    offer = to_partner_offer(make_ad())
    assert offer.source == ADZUNA
    assert offer.offer_id == "adzuna-4950123456"
    payload = offer.payload
    assert payload["intitule"] == "Développeur Java H/F"
    assert payload["description"] == "Nous recherchons & recrutons…"
    assert payload["dateCreation"] == "2026-12-16T10:22:31.000Z"
    assert payload["entreprise"] == {"nom": "Synergie"}
    assert payload["typeContrat"] == "CDI"
    assert payload["origineOffre"]["urlOrigine"] == "https://www.adzuna.fr/land/ad/4950123456"
    assert offer.expires_at == datetime(2026, 12, 16, 10, 22, 31) + ASSUMED_LIFETIME


def test_la_normalisation_lit_l_annonce_comme_une_offre_france_travail():
    normalized = normalize_offer(to_partner_offer(make_ad()).payload)
    assert normalized["location"]["departementCode"] == "92"
    assert normalized["location"]["regionCode"] == "11"
    assert normalized["contract"]["category"] == "cdi"
    assert normalized["comparableSalary"] == {"min": 40000.0, "max": 48000.0, "mid": 44000.0}
    assert normalized["dedupKey"] == "developpeur java|synergie|92"


def test_un_salaire_estime_par_adzuna_n_est_pas_repris():
    assert salary_label(40000, 48000, "1") is None
    assert "salaire" not in to_partner_offer(make_ad(salary_is_predicted="1")).payload


def test_un_montant_unique_donne_un_salaire_sans_fourchette():
    assert salary_label(30000, 30000, "0") == "Annuel de 30000.0 Euros"
    assert salary_label(None, 30000, "0") == "Annuel de 30000.0 Euros"
    assert salary_label(None, None, "0") is None


@pytest.mark.parametrize(
    ("area", "label"),
    [
        (["France", "Ile-de-France", "Paris", "Paris 11e Arrondissement"], "75 - Paris 11e Arrondissement"),
        (["France", "Auvergne-Rhône-Alpes", "Rhône"], "69 - Rhône"),
        (["France", "Bretagne"], "Bretagne"),
        (["France"], "Paris"),
    ],
)
def test_le_lieu_est_lu_du_plus_precis_au_plus_large(area, label):
    assert work_place({"location": {"area": area, "display_name": "Paris"}})["libelle"] == label


def test_une_annonce_sans_identifiant_intitule_ou_date_est_ignoree():
    assert to_partner_offer(make_ad(ad_id="")) is None
    assert to_partner_offer(make_ad(title="  ")) is None
    assert to_partner_offer(make_ad(created="hier")) is None


def test_le_texte_perd_ses_balises():
    assert plain_text("<b>Chef</b>  de   rang") == "Chef de rang"


class FakeAdzuna:
    def __init__(self, pages: list[list[dict]]) -> None:
        self.pages = pages
        self.calls = 0

    def newest(self, page: int, max_days_old: int) -> AdzunaPage:
        self.calls += 1
        results = self.pages[page - 1] if page <= len(self.pages) else []
        return AdzunaPage(results=results, count=sum(map(len, self.pages)))


def test_la_collecte_s_arrete_sur_une_page_deja_vue(db, now):
    db.offers.insert_one({"_id": "adzuna-3", "source": ADZUNA, "status": "open"})
    db.offers.insert_one({"_id": "adzuna-4", "source": ADZUNA, "status": "open"})
    client = FakeAdzuna([[make_ad("1"), make_ad("2")], [make_ad("3"), make_ad("4")], [make_ad("5")]])
    summary = collect_adzuna(db, client, now)
    assert client.calls == 2
    assert summary["new"] == 2
    assert summary["caughtUp"] is True
    assert db.offers.find_one({"_id": "adzuna-1"})["status"] == "open"
    assert db.offers_raw.count_documents({"source": ADZUNA}) == 4


def test_la_collecte_respecte_le_plafond_d_appels(db, now):
    client = FakeAdzuna([[make_ad(str(index))] for index in range(1, 10)])
    summary = collect_adzuna(db, client, now, max_calls=3)
    assert client.calls == 3
    assert summary["caughtUp"] is False
    assert db.offers.count_documents({}) == 3


def test_une_annonce_marquee_doublon_le_reste_quand_adzuna_la_renvoie(db, now):
    collect_adzuna(db, FakeAdzuna([[make_ad("1")]]), now)
    db.offers.update_one({"_id": "adzuna-1"}, {"$set": {"status": "duplicate"}})
    collect_adzuna(db, FakeAdzuna([[make_ad("1")]]), now)
    assert db.offers.find_one({"_id": "adzuna-1"})["status"] == "duplicate"
