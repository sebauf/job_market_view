"""Import de Choisir le service public : traduction d'une ligne, offres en ligne, fichier le plus récent."""
from datetime import datetime

from src.collect.public_service_offers import import_public_service_offers, latest_offers_file, open_offers
from src.public_service.translate import MAX_PUBLICATION, commune_name, contract, offer_id, to_partner_offer
from src.refine.normalize import normalize_offer
from src.sources import PUBLIC_SERVICE


def make_row(**extra) -> dict:
    row = {
        "Organisme de rattachement": "Communes",
        "Référence": "O006260102000050",
        "Versant": "Fonction Publique Territoriale",
        "Métier": "Chargée / Chargé d'entretien des locaux",
        "Nature de l'emploi": "Emploi ouvert aux titulaires et aux contractuels",
        "Durée du contrat": "",
        "Intitulé du poste": "Agent d'entretien des écoles  (h/f) - Commune de Nice",
        "Localisation du poste": "Alpes Maritimes (06)",
        "Lieu d'affectation": "Hôtel de Ville 5 RUE HOTEL DE VILLE : 06000 Nice",
        "Lieu d'affectation (sans géolocalisation)": "Nice",
        "Date de début de publication par défaut": "02/12/2026",
        "Date de fin de publication par défaut": "31/12/2026",
        "Date de première publication": "02/12/2026",
        "Employeur": "",
        "Catégorie": "Catégorie C (employé)",
        "Temps Plein": " Oui",
        "Nature de contrat": "",
    }
    row.update(extra)
    return row


def test_une_ligne_devient_une_offre_au_format_france_travail():
    offer = to_partner_offer(make_row())
    assert offer.source == PUBLIC_SERVICE
    assert offer.offer_id == offer_id("O006260102000050")
    assert offer.offer_id.startswith("csp-")
    assert offer.expires_at == datetime(2027, 1, 1)
    payload = offer.payload
    assert payload["dateCreation"] == "2026-12-02T00:00:00.000Z"
    assert payload["lieuTravail"] == {"codePostal": "06000", "libelle": "06 - Nice"}
    assert payload["appellationlibelle"] == "Chargée / Chargé d'entretien des locaux"
    assert "entreprise" not in payload


def test_la_normalisation_lit_le_lieu_et_le_temps_de_travail():
    normalized = normalize_offer(to_partner_offer(make_row()).payload)
    assert normalized["location"]["departementCode"] == "06"
    assert normalized["workingTime"]["fullTime"] is True
    assert normalized["contract"]["category"] == "unknown"
    assert normalized["company"]["status"] == "partner_unnamed"
    assert normalized["company"]["via"] == "Choisir le service public"


def test_l_employeur_donne_une_cle_de_rapprochement():
    payload = to_partner_offer(make_row(Employeur="Ville de Nice\nDirection de l'éducation")).payload
    assert payload["entreprise"] == {"nom": "Ville de Nice"}
    assert normalize_offer(payload)["dedupKey"] == "agent d entretien des ecoles commune de nice|ville de nice|06"


def test_le_contrat_n_est_pose_que_quand_le_fichier_le_dit():
    assert contract(make_row(**{"Nature de contrat": "CDI"}))["typeContrat"] == "CDI"
    assert contract(make_row(**{"Nature de contrat": "CDD de 3 ans"})) == {"typeContrat": "CDD", "typeContratLibelle": "CDD - 3 An(s)"}
    contractors = make_row(**{"Nature de l'emploi": "Emploi ouvert uniquement aux contractuels", "Durée du contrat": "12 mois"})
    assert contract(contractors) == {"typeContrat": "CDD", "typeContratLibelle": "CDD - 12 Mois"}
    assert "typeContrat" not in contract(make_row())


def test_une_fin_de_publication_aberrante_est_bornee():
    offer = to_partner_offer(make_row(**{"Date de fin de publication par défaut": "31/12/9999"}))
    assert offer.expires_at == datetime(2026, 12, 2) + MAX_PUBLICATION


def test_la_commune_suit_le_code_postal():
    assert commune_name("75007 Paris") == "Paris"
    assert commune_name("Tribunal judiciaire, 35000 RENNES") == "RENNES"
    assert commune_name("35033 Rennes cedex 9") == "Rennes"
    assert commune_name("Bâtiment A, rue de la Paix") is None


def test_seules_les_offres_en_ligne_sont_gardees_une_par_reference():
    rows = [
        make_row(**{"Date de fin de publication par défaut": "01/12/2026"}),
        make_row(**{"Référence": "B", "Date de première publication": "01/11/2026"}),
        make_row(**{"Référence": "B", "Date de première publication": "05/12/2026", "Intitulé du poste": "Republiée"}),
        make_row(**{"Référence": ""}),
    ]
    offers = open_offers(rows, datetime(2026, 12, 9))
    assert [offer.payload["intitule"] for offer in offers] == ["Republiée"]


def test_l_import_ecrit_les_offres_et_se_journalise(db, now):
    summary = import_public_service_offers(db, [make_row()], "20261206", "https://exemple/offres.csv", now)
    assert summary["openOffers"] == 1
    stored = db.offers.find_one({"source": PUBLIC_SERVICE})
    assert stored["status"] == "open"
    assert stored["expiresAt"] == datetime(2027, 1, 1)
    run = db.ingestion_runs.find_one({"kind": "public_service_offers"})
    assert run["complete"] is True and run["url"] == "https://exemple/offres.csv"


def test_le_fichier_retenu_est_le_plus_recent_par_sa_date():
    dataset = {
        "resources": [
            {"title": "offres-datagouv-20251228.csv", "url": "https://a"},
            {"title": "offres-datagouv-20261122.csv", "url": "https://b"},
            {"title": "documentation.pdf", "url": "https://c"},
        ]
    }
    assert latest_offers_file(dataset) == ("20261122", "https://b")
    assert latest_offers_file({"resources": []}) is None
