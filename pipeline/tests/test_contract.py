import pytest

from src.refine.contract import normalize_contract, normalize_working_time, parse_duration, parse_weekly_hours


def test_cdi():
    contract = normalize_contract({"typeContrat": "CDI", "typeContratLibelle": "CDI", "natureContrat": "Contrat travail", "alternance": False})
    assert (contract["category"], contract["permanent"], contract["durationDays"], contract["workStudy"]) == ("cdi", True, None, False)


@pytest.mark.parametrize(
    ("code", "libelle", "category", "days"),
    [
        ("MIS", "Intérim - 15 Jour(s)", "interim", 15),
        ("MIS", "Mission intérimaire - 5 Jour(s)", "interim", 5),
        ("MIS", "Intérim - 3 Mois", "interim", 91),
        ("CDD", "CDD - 1 An(s)", "cdd", 365),
        ("SAI", "Saisonnier - 4 Mois", "seasonal", 122),
    ],
)
def test_contrat_temporaire_et_sa_duree_en_jours(code, libelle, category, days):
    contract = normalize_contract({"typeContrat": code, "typeContratLibelle": libelle})
    assert (contract["category"], contract["permanent"], contract["durationDays"]) == (category, False, days)


def test_duree_lue_dans_le_libelle():
    assert parse_duration("Intérim - 3 Mois") == (3.0, "month")
    assert parse_duration("CDI") == (None, None)


def test_cdi_interimaire_est_un_cdi():
    assert normalize_contract({"typeContrat": "DIN"})["category"] == "cdi"


def test_profession_liberale_n_est_pas_un_contrat_de_travail():
    contract = normalize_contract({"typeContrat": "LIB", "typeContratLibelle": "Profession libérale"})
    assert (contract["category"], contract["permanent"]) == ("self_employed", None)


def test_cdd_d_insertion_signale():
    contract = normalize_contract({"typeContrat": "DDI"})
    assert (contract["category"], contract["insertion"]) == ("cdd", True)


def test_code_inconnu_garde_et_classe_autre():
    assert normalize_contract({"typeContrat": "XYZ"})["category"] == "other"
    assert normalize_contract({"typeContrat": "XYZ"})["code"] == "XYZ"


def test_type_absent():
    assert normalize_contract({})["category"] == "unknown"


def test_alternance_deduite_de_la_nature_si_le_booleen_manque():
    assert normalize_contract({"typeContrat": "CDD", "natureContrat": "Cont. professionnalisation"})["workStudy"] is True
    assert normalize_contract({"typeContrat": "CDD", "natureContrat": "Contrat apprentissage", "alternance": False})["workStudy"] is False


@pytest.mark.parametrize(
    ("libelle", "hours"),
    [
        ("35H/semaine\nTravail en journée", 35.0),
        ("Temps partiel - 24H/semaine\nTravail en journée", 24.0),
        ("24H30/semaine", 24.5),
        ("39H Horaires normaux", 39.0),
        ("Travail en journée", None),
        ("99H/semaine", None),
        (None, None),
    ],
)
def test_heures_hebdomadaires(libelle, hours):
    assert parse_weekly_hours(libelle) == hours


def test_temps_partiel_selon_le_libelle_converti():
    working_time = normalize_working_time(
        {"dureeTravailLibelle": "Temps partiel - 24H/semaine\nTravail en journée", "dureeTravailLibelleConverti": "Temps partiel"}
    )
    assert (working_time["weeklyHours"], working_time["fullTime"]) == (24.0, False)


def test_temps_plein_deduit_des_heures_si_le_libelle_converti_manque():
    assert normalize_working_time({"dureeTravailLibelle": "39H Horaires normaux"})["fullTime"] is True
    assert normalize_working_time({})["fullTime"] is None
