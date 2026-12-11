import pytest

from src.refine.salary import (
    HOURS_PER_MONTH,
    SalaryContext,
    corrected_period,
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
            "period": "annual", "currency": "EUR", "basis": "gross", "min": 35000.0, "max": 40000.0, "flags": [],
        }

    def test_mensuel_net(self):
        parsed = parse_salary_text("2 000 € net par mois")
        assert (parsed["period"], parsed["basis"], parsed["min"]) == ("monthly", "net", 2000.0)

    def test_horaire_avec_point_decimal(self):
        parsed = parse_salary_text("Taux horaire : 12.31€/h brut")
        assert (parsed["period"], parsed["min"], parsed["basis"]) == ("hourly", 12.31, "gross")

    def test_point_separateur_de_milliers(self):
        assert parse_salary_text("1.800,50 € brut mensuel")["min"] == 1800.5

    def test_fourchette_sans_periode_rien_n_est_devine(self):
        assert parse_salary_text("2000 à 2500 € selon profil") is None

    def test_montant_seul_hors_plage_mensuelle_rien_n_est_devine(self):
        assert parse_salary_text("500 € de prime") is None
        assert parse_salary_text("12000 € selon profil") is None

    def test_sans_montant(self):
        assert parse_salary_text("Selon convention collective") is None


def test_horaire_temps_plein_annualise():
    salary = normalize_salary({"libelle": "Horaire de 12.5 Euros"}, SalaryContext(weekly_hours=35.0, full_time=True))
    assert salary["status"] == "parsed"
    assert salary["source"] == "label"
    assert salary["basis"] == "gross"
    assert salary["annualMin"] == round(12.5 * 35 * 52, 2) == 22750.0
    assert salary["fullTimeAnnualMin"] == round(12.5 * HOURS_PER_MONTH * 12, 2)
    assert salary["flags"] == []


def test_mensuel_sur_13_mois():
    salary = normalize_salary({"libelle": "Mensuel de 2000.0 Euros sur 13 mois"}, SalaryContext(weekly_hours=35.0, full_time=True))
    assert (salary["monthsPerYear"], salary["annualMin"]) == (13.0, 26000.0)


def test_annuel_sur_13_mois_n_est_pas_multiplie():
    salary = normalize_salary({"libelle": "Annuel de 25000.0 Euros - Sur 13 mois"}, SalaryContext(weekly_hours=35.0, full_time=True))
    assert (salary["annualMin"], salary["fullTimeAnnualMin"]) == (25000.0, 25000.0)


def test_temps_partiel_ramene_a_l_equivalent_temps_plein():
    salary = normalize_salary({"libelle": "Mensuel de 1200.0 Euros à 1400.0 Euros"}, SalaryContext(weekly_hours=24.0, full_time=False))
    assert (salary["annualMin"], salary["annualMax"]) == (14400.0, 16800.0)
    assert salary["fullTimeAnnualMin"] == 21000.0  # 14 400 × 35 / 24


def test_temps_partiel_non_chiffre_pas_d_equivalent_temps_plein():
    salary = normalize_salary({"libelle": "Mensuel de 1200.0 Euros"}, SalaryContext(weekly_hours=None, full_time=False))
    assert (salary["annualMin"], salary["fullTimeAnnualMin"]) == (14400.0, None)


def test_temps_de_travail_inconnu_suppose_temps_plein_et_le_dit():
    salary = normalize_salary({"libelle": "Mensuel de 2000.0 Euros"}, SalaryContext(weekly_hours=None, full_time=None))
    assert salary["fullTimeAnnualMin"] == 24000.0
    assert "assumed_full_time" in salary["flags"]


def test_cachet_non_annualise():
    salary = normalize_salary({"libelle": "Cachet de 150 Euros"}, SalaryContext(weekly_hours=None, full_time=None))
    assert (salary["status"], salary["annualMin"], salary["fullTimeAnnualMin"], salary["flags"]) == ("parsed", None, None, [])


def test_bornes_inversees_remises_dans_l_ordre_et_signalees():
    salary = normalize_salary({"libelle": "Mensuel de 2500.0 Euros à 2000.0 Euros"}, SalaryContext(weekly_hours=35.0, full_time=True))
    assert (salary["min"], salary["max"]) == (2000.0, 2500.0)
    assert "min_above_max" in salary["flags"]


def test_salaire_sous_le_smic_signale_sans_etre_corrige():
    salary = normalize_salary({"libelle": "Mensuel de 900.0 Euros"}, SalaryContext(weekly_hours=35.0, full_time=True))
    assert salary["annualMin"] == 10800.0
    assert "below_minimum_wage" in salary["flags"]


def test_smic_de_l_ancienne_revalorisation_toléré():
    salary = normalize_salary({"libelle": "Horaire de 12.31 Euros"}, SalaryContext(weekly_hours=35.0, full_time=True))
    assert salary["flags"] == []


def test_smic_de_mayotte():
    libelle = {"libelle": "Horaire de 9.71 Euros"}
    assert "below_minimum_wage" in normalize_salary(libelle, SalaryContext(35.0, True))["flags"]
    assert normalize_salary(libelle, SalaryContext(35.0, True, minimum_hourly_wage=9.71))["flags"] == []


def test_montant_invraisemblable_signale():
    salary = normalize_salary({"libelle": "Annuel de 450000.0 Euros"}, SalaryContext(weekly_hours=35.0, full_time=True))
    assert "implausibly_high" in salary["flags"]


def test_commentaire_libre_lu_faute_de_libelle():
    salary = normalize_salary({"commentaire": "Entre 2 000 et 2 400 € brut par mois"}, SalaryContext(weekly_hours=35.0, full_time=True))
    assert (salary["source"], salary["period"], salary["min"], salary["max"]) == ("comment", "monthly", 2000.0, 2400.0)
    assert salary["annualMax"] == 28800.0


def test_salaire_net_jamais_signale_sous_le_smic_brut():
    salary = normalize_salary({"commentaire": "1 300 € net par mois"}, SalaryContext(weekly_hours=35.0, full_time=True))
    assert salary["basis"] == "net"
    assert salary["flags"] == []


@pytest.mark.parametrize(
    ("salaire", "status"),
    [
        (None, "absent"),
        ({}, "absent"),
        ({"commentaire": "Selon profil"}, "absent"),
        ({"commentaire": "2000 à 2500 € selon profil"}, "unparsed"),
        ({"libelle": "Selon grille"}, "unparsed"),
    ],
)
def test_statut_quand_rien_n_est_exploitable(salaire, status):
    salary = normalize_salary(salaire, SalaryContext(weekly_hours=None, full_time=None))
    assert salary["status"] == status
    assert "annualMin" not in salary


TEMPS_PLEIN = SalaryContext(weekly_hours=35.0, full_time=True)


class TestPeriodeCorrigee:
    """S1 : un montant qui contredit la période annoncée est relu dans la bonne, drapeau `period_corrected`."""

    @pytest.mark.parametrize(
        ("libelle", "period", "full_time_min"),
        [
            ("Mensuel de 12.31 Euros", "hourly", round(12.31 * HOURS_PER_MONTH * 12, 2)),
            ("Annuel de 13.0 Euros", "hourly", round(13.0 * HOURS_PER_MONTH * 12, 2)),
            ("Annuel de 2200.0 Euros", "monthly", 26400.0),
            ("Mensuel de 30000.0 Euros à 36000.0 Euros sur 12 mois", "annual", 30000.0),
            ("Horaire de 1900.0 Euros", "monthly", 22800.0),
            ("Horaire de 28000.0 Euros", "annual", 28000.0),
        ],
    )
    def test_periode_corrigee_d_apres_le_montant(self, libelle, period, full_time_min):
        salary = normalize_salary({"libelle": libelle}, TEMPS_PLEIN)
        assert (salary["period"], salary["fullTimeAnnualMin"]) == (period, full_time_min)
        assert salary["declaredPeriod"] != period
        assert "period_corrected" in salary["flags"]
        assert "below_minimum_wage" not in salary["flags"]
        assert "implausibly_high" not in salary["flags"]

    def test_min_et_max_doivent_tomber_dans_la_plage(self):
        salary = normalize_salary({"libelle": "Mensuel de 12.6 Euros à 1911.0 Euros"}, TEMPS_PLEIN)
        assert (salary["period"], salary["declaredPeriod"]) == ("monthly", "monthly")
        assert "period_corrected" not in salary["flags"]
        assert "below_minimum_wage" in salary["flags"]

    def test_controle_du_smic_sur_la_periode_corrigee(self):
        salary = normalize_salary({"libelle": "Mensuel de 9.0 Euros"}, TEMPS_PLEIN)
        assert salary["period"] == "hourly"
        assert {"period_corrected", "below_minimum_wage"} <= set(salary["flags"])

    @pytest.mark.parametrize(
        ("period", "low", "high", "expected"),
        [
            ("monthly", 9.0, 100.0, "hourly"),  # bornes comprises
            ("monthly", 8.99, 12.0, None),
            ("monthly", 100.0, 1000.0, None),
            ("monthly", 10000.0, 14999.0, None),  # entre deux plages : ambigu
            ("monthly", 15000.0, 15000.0, "annual"),
            ("annual", 1000.0, 10000.0, "monthly"),
            ("annual", 10001.0, 10001.0, None),
            ("hourly", 12.0, 13.0, None),
            ("weekly", 20.0, 20.0, None),
        ],
    )
    def test_plages_de_correction(self, period, low, high, expected):
        assert corrected_period(period, low, high) == expected

    def test_aucune_correction_hors_euros(self):
        salary = normalize_salary({"libelle": "Mensuel de 200000 Francs CFP"}, TEMPS_PLEIN)
        assert (salary["currency"], salary["period"]) == ("XPF", "monthly")
        assert "period_corrected" not in salary["flags"]

    def test_aucune_correction_dans_un_commentaire_libre(self):
        salary = normalize_salary({"commentaire": "prime annuelle de 1 500 € brut"}, TEMPS_PLEIN)
        assert (salary["source"], salary["period"]) == ("comment", "annual")
        assert "period_corrected" not in salary["flags"]

    def test_periode_annoncee_gardee_sans_correction(self):
        salary = normalize_salary({"libelle": "Mensuel de 2000.0 Euros"}, TEMPS_PLEIN)
        assert salary["declaredPeriod"] == salary["period"] == "monthly"


class TestFourchetteTropLarge:
    """S2 : max > 3 × min → `range_too_wide`."""

    def test_fourchette_trop_large_signalee(self):
        salary = normalize_salary({"libelle": "Mensuel de 2000.0 Euros à 25000.0 Euros"}, TEMPS_PLEIN)
        assert "range_too_wide" in salary["flags"]

    def test_triple_exact_accepte(self):
        salary = normalize_salary({"libelle": "Mensuel de 2000.0 Euros à 6000.0 Euros"}, TEMPS_PLEIN)
        assert "range_too_wide" not in salary["flags"]


class TestPeriodeSupposee:
    """S3 : commentaire sans mot de période, un montant seul de 1 000 à 10 000 € est mensuel (`assumed_period`)."""

    def test_montant_net_seul_lu_comme_mensuel(self):
        salary = normalize_salary({"commentaire": "1550€ net"}, TEMPS_PLEIN)
        assert (salary["status"], salary["period"], salary["basis"], salary["min"]) == ("parsed", "monthly", "net", 1550.0)
        assert "assumed_period" in salary["flags"]

    def test_montant_brut_avec_prime_lu_comme_mensuel(self):
        # SMIC de 2025 (11,88 €), celui de la date de création d'une telle offre.
        context = SalaryContext(35.0, True, minimum_hourly_wage=11.88)
        salary = normalize_salary({"commentaire": "1716.32 € brut + SEGUR : 238€"}, context)
        assert (salary["period"], salary["basis"], salary["min"], salary["annualMin"]) == ("monthly", "gross", 1716.32, 20595.84)
        assert salary["flags"] == ["assumed_period"]

    def test_mot_de_periode_present_rien_n_est_suppose(self):
        assert parse_salary_text("2 000 € net par mois")["flags"] == []


class TestHeuresNeSontPasUnePeriode:
    """S4 : « 39 heures » est une durée de travail, pas un taux horaire."""

    @pytest.mark.parametrize("texte", ["à partir de 2083 € brut pour 39 heures", "2100 € pour une mission de 3 heures"])
    def test_nombre_d_heures_ignore(self, texte):
        parsed = parse_salary_text(texte)
        assert parsed["period"] == "monthly"
        assert parsed["flags"] == ["assumed_period"]

    @pytest.mark.parametrize(
        "texte", ["12.50 €/h brut", "12,80 € de l'heure", "13 € de l’heure", "taux horaire 12.60 €", "12.70 € par heure", "12.9 €/heure"]
    )
    def test_formes_horaires_gardees(self, texte):
        assert parse_salary_text(texte)["period"] == "hourly"


class TestAlternance:
    """S5 : un alternant porte `work_study`, jamais `below_minimum_wage`."""

    def test_apprenti_sous_le_smic_signale_alternance(self):
        salary = normalize_salary({"libelle": "Mensuel de 900.0 Euros"}, SalaryContext(35.0, True, work_study=True))
        assert "work_study" in salary["flags"]
        assert "below_minimum_wage" not in salary["flags"]

    def test_alternant_au_dessus_du_smic_signale_aussi(self):
        salary = normalize_salary({"libelle": "Mensuel de 2000.0 Euros"}, SalaryContext(35.0, True, work_study=True))
        assert salary["flags"] == ["work_study"]


class TestHorairesReduits:
    """S6 : moins de 10 h par semaine → `short_hours`, pour suivi."""

    def test_deux_heures_par_semaine_signalees(self):
        salary = normalize_salary({"libelle": "Horaire de 13.0 Euros"}, SalaryContext(weekly_hours=2.0, full_time=False))
        assert "short_hours" in salary["flags"]

    def test_dix_heures_non_signalees(self):
        salary = normalize_salary({"libelle": "Horaire de 13.0 Euros"}, SalaryContext(weekly_hours=10.0, full_time=False))
        assert "short_hours" not in salary["flags"]

    def test_duree_inconnue_non_signalee(self):
        salary = normalize_salary({"libelle": "Horaire de 13.0 Euros"}, SalaryContext())
        assert "short_hours" not in salary["flags"]


class TestMontantNul:
    """S7 : un montant nul ou négatif rend le salaire illisible."""

    @pytest.mark.parametrize(
        "salaire",
        [
            {"libelle": "Mensuel de 0 Euros"},
            {"libelle": "Mensuel de 0.0 Euros à 2000.0 Euros"},
            {"commentaire": "0 € brut par mois"},
        ],
    )
    def test_montant_nul_illisible(self, salaire):
        assert normalize_salary(salaire, TEMPS_PLEIN)["status"] == "unparsed"


class TestSmicDate:
    """S8 : le SMIC comparé est celui passé par le contexte (date de création de l'offre)."""

    def test_smic_de_janvier_2026_accepte_pour_une_offre_de_janvier(self):
        libelle = {"libelle": "Horaire de 11.50 Euros"}
        assert "below_minimum_wage" in normalize_salary(libelle, SalaryContext(35.0, True, minimum_hourly_wage=12.51))["flags"]
        assert normalize_salary(libelle, SalaryContext(35.0, True, minimum_hourly_wage=12.02))["flags"] == []
