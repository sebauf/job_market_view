from src.refine.salary_value import comparable_salary, comparable_salary_range


def salaire(**extra):
    base = {"status": "parsed", "currency": "EUR", "basis": "gross", "fullTimeAnnualMin": 30000.0, "flags": []}
    return base | extra


def test_milieu_de_la_fourchette():
    assert comparable_salary(salaire(fullTimeAnnualMax=34000.0)) == 32000.0


def test_montant_seul():
    assert comparable_salary(salaire(fullTimeAnnualMax=None)) == 30000.0


def test_hypothese_temps_plein_gardee():
    assert comparable_salary(salaire(flags=["assumed_full_time"])) == 30000.0


def test_ecarte_les_salaires_inexploitables():
    assert comparable_salary(None) is None
    assert comparable_salary({"status": "absent"}) is None
    assert comparable_salary(salaire(basis="net")) is None
    assert comparable_salary(salaire(currency="USD")) is None
    assert comparable_salary(salaire(fullTimeAnnualMin=None)) is None
    for flag in ("min_above_max", "below_minimum_wage", "implausibly_high", "range_too_wide", "work_study"):
        assert comparable_salary(salaire(flags=[flag])) is None


def test_corrections_et_signaux_de_suivi_gardes():
    for flag in ("period_corrected", "assumed_period", "short_hours"):
        assert comparable_salary(salaire(flags=[flag])) == 30000.0


def test_fourchette_exploitable():
    assert comparable_salary_range(salaire(fullTimeAnnualMax=34000.0)) == {"min": 30000.0, "max": 34000.0, "mid": 32000.0}


def test_montant_seul_donne_une_fourchette_reduite_a_un_point():
    assert comparable_salary_range(salaire(fullTimeAnnualMax=None)) == {"min": 30000.0, "max": 30000.0, "mid": 30000.0}


def test_fourchette_absente_quand_le_salaire_est_ecarte():
    assert comparable_salary_range(salaire(basis="net")) is None
    assert comparable_salary_range(salaire(flags=["below_minimum_wage"])) is None
