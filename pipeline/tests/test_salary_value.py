from src.aggregate.salary_value import comparable_salary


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
    for flag in ("min_above_max", "below_minimum_wage", "implausibly_high"):
        assert comparable_salary(salaire(flags=[flag])) is None
