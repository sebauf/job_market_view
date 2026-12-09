import pytest

from src.refine.salary import (
    HOURS_PER_MONTH,
    MINIMUM_HOURLY_WAGE_MAYOTTE,
    normalize_salary,
    parse_salary_label,
    parse_salary_text,
)


class TestLibelleStructure:
    @pytest.mark.parametrize(
        ("libelle", "period", "low", "high", "months"),
        [
            ("Horaire de 12.31 Euros", "hourly", 12.31, 12.31, None),
            ("Horaire de 12.51 Euros à 13.0 Euros", "hourly", 12.51, 13.0, None),
            ("Mensuel de 1867.02 Euros à 2250.0 Euros", "monthly", 1867.02, 2250.0, None),
            ("Annuel de 26400,00 Euros sur 12 mois", "annual", 26400.0, 26400.0, 12.0),
            ("Annuel de 22769.0 Euros à 25000.0 Euros sur 13 mois", "annual", 22769.0, 25000.0, 13.0),
            ("Annuel de 25000.0 Euros - Sur 13 mois", "annual", 25000.0, 25000.0, 13.0),
            ("Mensuel de 2000.0 Euros - selon expérience", "monthly", 2000.0, 2000.0, None),
            ("Horaire de 12.31 Euros à 12.32 Euros - IFM, ICP, CET", "hourly", 12.31, 12.32, None),
            ("Cachet de 50000,00 Euros à 55000,00 Euros", "per_performance", 50000.0, 55000.0, None),
        ],
    )
    def test_formes_relevees_dans_l_api(self, libelle, period, low, high, months):
        parsed = parse_salary_label(libelle)
        assert parsed == {"period": period, "currency": "EUR", "min": low, "max": high, "monthsPerYear": months}

    def test_commentaire_avec_chiffres_apres_le_tiret(self):
        parsed = parse_salary_label("Mensuel de 1867.02 Euros - le salaire sera versé fin janvier 2027")
        assert (parsed["min"], parsed["max"]) == (1867.02, 1867.02)

    @pytest.mark.parametrize("libelle", ["Selon profil", "Autre", "Mensuel", "Trimestriel de 100 Euros"])
    def test_forme_inconnue(self, libelle):
        assert parse_salary_label(libelle) is None


class TestTexteLibre:
    def test_fourchette_en_k_euros_est_annuelle(self):
        assert parse_salary_text("35 à 40 k€ brut selon expérience") == {
            "period": "annual", "currency": "EUR", "basis": "gross", "min": 35000.0, "max": 40000.0,
        }

    def test_mensuel_net(self):
        parsed = parse_salary_text("2 000 € net par mois")
        assert (parsed["period"], parsed["basis"], parsed["min"]) == ("monthly", "net", 2000.0)

    def test_horaire_avec_point_decimal(self):
        parsed = parse_salary_text("Taux horaire : 12.31€/h brut")
        assert (parsed["period"], parsed["min"], parsed["basis"]) == ("hourly", 12.31, "gross")

    def test_point_separateur_de_milliers(self):
        assert parse_salary_text("1.800,50 € brut mensuel")["min"] == 1800.5

    def test_sans_periode_rien_n_est_devine(self):
        assert parse_salary_text("2000 € selon profil") is None

    def test_sans_montant(self):
        assert parse_salary_text("Selon convention collective") is None


def test_horaire_temps_plein_annualise():
    salary = normalize_salary({"libelle": "Horaire de 12.5 Euros"}, weekly_hours=35.0, full_time=True)
    assert salary["status"] == "parsed"
    assert salary["source"] == "label"
    assert salary["basis"] == "gross"
    assert salary["annualMin"] == round(12.5 * 35 * 52, 2) == 22750.0
    assert salary["fullTimeAnnualMin"] == round(12.5 * HOURS_PER_MONTH * 12, 2)
    assert salary["flags"] == []


def test_mensuel_sur_13_mois():
    salary = normalize_salary({"libelle": "Mensuel de 2000.0 Euros sur 13 mois"}, weekly_hours=35.0, full_time=True)
    assert (salary["monthsPerYear"], salary["annualMin"]) == (13.0, 26000.0)


def test_annuel_sur_13_mois_n_est_pas_multiplie():
    salary = normalize_salary({"libelle": "Annuel de 25000.0 Euros - Sur 13 mois"}, weekly_hours=35.0, full_time=True)
    assert (salary["annualMin"], salary["fullTimeAnnualMin"]) == (25000.0, 25000.0)


def test_temps_partiel_ramene_a_l_equivalent_temps_plein():
    salary = normalize_salary({"libelle": "Mensuel de 1200.0 Euros à 1400.0 Euros"}, weekly_hours=24.0, full_time=False)
    assert (salary["annualMin"], salary["annualMax"]) == (14400.0, 16800.0)
    assert salary["fullTimeAnnualMin"] == 21000.0  # 14 400 × 35 / 24


def test_temps_partiel_non_chiffre_pas_d_equivalent_temps_plein():
    salary = normalize_salary({"libelle": "Mensuel de 1200.0 Euros"}, weekly_hours=None, full_time=False)
    assert (salary["annualMin"], salary["fullTimeAnnualMin"]) == (14400.0, None)


def test_temps_de_travail_inconnu_suppose_temps_plein_et_le_dit():
    salary = normalize_salary({"libelle": "Mensuel de 2000.0 Euros"}, weekly_hours=None, full_time=None)
    assert salary["fullTimeAnnualMin"] == 24000.0
    assert "assumed_full_time" in salary["flags"]


def test_cachet_non_annualise():
    salary = normalize_salary({"libelle": "Cachet de 150 Euros"}, weekly_hours=None, full_time=None)
    assert (salary["status"], salary["annualMin"], salary["fullTimeAnnualMin"], salary["flags"]) == ("parsed", None, None, [])


def test_bornes_inversees_remises_dans_l_ordre_et_signalees():
    salary = normalize_salary({"libelle": "Mensuel de 2500.0 Euros à 2000.0 Euros"}, weekly_hours=35.0, full_time=True)
    assert (salary["min"], salary["max"]) == (2000.0, 2500.0)
    assert "min_above_max" in salary["flags"]


def test_salaire_sous_le_smic_signale_sans_etre_corrige():
    salary = normalize_salary({"libelle": "Mensuel de 900.0 Euros"}, weekly_hours=35.0, full_time=True)
    assert salary["annualMin"] == 10800.0
    assert "below_minimum_wage" in salary["flags"]


def test_smic_de_l_ancienne_revalorisation_toléré():
    salary = normalize_salary({"libelle": "Horaire de 12.31 Euros"}, weekly_hours=35.0, full_time=True)
    assert salary["flags"] == []


def test_smic_de_mayotte():
    libelle = {"libelle": "Horaire de 9.71 Euros"}
    assert "below_minimum_wage" in normalize_salary(libelle, 35.0, True)["flags"]
    assert normalize_salary(libelle, 35.0, True, MINIMUM_HOURLY_WAGE_MAYOTTE)["flags"] == []


def test_annuel_saisi_en_mensuel_signale():
    salary = normalize_salary({"libelle": "Mensuel de 35000.0 Euros"}, weekly_hours=35.0, full_time=True)
    assert "implausibly_high" in salary["flags"]


def test_commentaire_libre_lu_faute_de_libelle():
    salary = normalize_salary({"commentaire": "Entre 2 000 et 2 400 € brut par mois"}, weekly_hours=35.0, full_time=True)
    assert (salary["source"], salary["period"], salary["min"], salary["max"]) == ("comment", "monthly", 2000.0, 2400.0)
    assert salary["annualMax"] == 28800.0


def test_salaire_net_jamais_signale_sous_le_smic_brut():
    salary = normalize_salary({"commentaire": "1 300 € net par mois"}, weekly_hours=35.0, full_time=True)
    assert salary["basis"] == "net"
    assert salary["flags"] == []


@pytest.mark.parametrize(
    ("salaire", "status"),
    [
        (None, "absent"),
        ({}, "absent"),
        ({"commentaire": "Selon profil"}, "absent"),
        ({"commentaire": "2000 € selon profil"}, "unparsed"),
        ({"libelle": "Selon grille"}, "unparsed"),
    ],
)
def test_statut_quand_rien_n_est_exploitable(salaire, status):
    salary = normalize_salary(salaire, weekly_hours=None, full_time=None)
    assert salary["status"] == status
    assert "annualMin" not in salary
