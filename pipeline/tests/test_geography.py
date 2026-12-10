import pytest

from src.refine.geography import coordinates, departement_of_commune, normalize_location
from src.refine.regions import DEPARTEMENT_REGION, REGION_NAMES


def test_le_referentiel_couvre_les_101_departements_et_18_regions():
    assert len(DEPARTEMENT_REGION) == 101
    assert set(DEPARTEMENT_REGION.values()) == set(REGION_NAMES)


@pytest.mark.parametrize(
    ("commune", "departement"),
    [("76660", "76"), ("2A004", "2A"), ("97411", "974"), ("75115", "75"), ("01053", "01")],
)
def test_departement_deduit_du_code_commune_insee(commune, departement):
    assert departement_of_commune(commune) == departement


def test_offre_localisee_a_la_commune():
    location = normalize_location(
        {"libelle": "76 - Sandouville", "latitude": 49.496735, "longitude": 0.319252, "codePostal": "76430", "commune": "76660"}
    )
    assert location == {
        "level": "commune",
        "label": "76 - Sandouville",
        "communeCode": "76660",
        "placeName": "Sandouville",
        "postalCode": "76430",
        "departementCode": "76",
        "regionCode": "28",
        "regionName": "Normandie",
        "latitude": 49.496735,
        "longitude": 0.319252,
    }


def test_commune_corse_rattachee_a_la_region_corse():
    location = normalize_location({"libelle": "2A - Ajaccio", "commune": "2A004"})
    assert (location["departementCode"], location["regionCode"]) == ("2A", "94")


def test_commune_nommee_sans_code_insee_reste_au_departement():
    location = normalize_location({"libelle": "33 - LIBOURNE", "latitude": 44.9125, "longitude": -0.2328, "codePostal": "33500"})
    assert (location["level"], location["placeName"], location["departementCode"]) == ("departement", "LIBOURNE", "33")
    assert location["latitude"] == 44.9125


def test_commune_inconnue_ne_devient_pas_un_nom_de_lieu():
    location = normalize_location({"libelle": "30 - Inconnu"})
    assert (location["level"], location["placeName"], location["regionCode"]) == ("departement", None, "76")


def test_departement_d_outre_mer_seul():
    location = normalize_location({"libelle": "972 - Martinique"})
    assert (location["level"], location["departementCode"], location["regionName"]) == ("departement", "972", "Martinique")


@pytest.mark.parametrize("libelle", ["Ile-de-France", "Île-de-France", "ILE DE FRANCE"])
def test_region_seule_quel_que_soit_l_ecriture(libelle):
    location = normalize_location({"libelle": libelle})
    assert (location["level"], location["regionCode"], location["departementCode"]) == ("region", "11", None)


def test_france_entiere():
    assert normalize_location({"libelle": "France"})["level"] == "country"


def test_etranger_reconnu_au_code_postal_99999():
    location = normalize_location({"libelle": "Monaco", "codePostal": "99999"})
    assert (location["level"], location["placeName"], location["departementCode"]) == ("foreign", "Monaco", None)


def test_collectivite_d_outre_mer_sans_region():
    location = normalize_location({"libelle": "975 - Saint-Pierre", "commune": "97502"})
    assert (location["departementCode"], location["regionCode"]) == ("975", None)


@pytest.mark.parametrize("lieu", [None, {}, {"libelle": "Quelque part"}])
def test_lieu_vide_ou_inattendu_est_inconnu_sans_erreur(lieu):
    assert normalize_location(lieu)["level"] == "unknown"


def test_coordonnees_en_texte_acceptees():
    assert coordinates("44.85", "0.49") == (44.85, 0.49)


@pytest.mark.parametrize(("lat", "lon"), [(0, 0), (None, 2.3), (95.0, 2.3), ("abc", "1"), (True, 1.0)])
def test_coordonnees_invalides_ecartees(lat, lon):
    assert coordinates(lat, lon) == (None, None)


def test_chaque_departement_d_une_region_a_un_nom():
    from src.refine.regions import DEPARTEMENT_NAMES, DEPARTEMENT_REGION, OVERSEAS_COLLECTIVITIES

    assert set(DEPARTEMENT_NAMES) == set(DEPARTEMENT_REGION) | OVERSEAS_COLLECTIVITIES
    assert len(DEPARTEMENT_REGION) == 101
