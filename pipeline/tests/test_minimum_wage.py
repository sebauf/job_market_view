from datetime import date

import pytest

from src.refine.minimum_wage import minimum_hourly_wage, parse_creation_date


@pytest.mark.parametrize(
    ("created_on", "expected"),
    [
        (date(2026, 1, 15), 12.02),
        (date(2026, 5, 31), 12.02),
        (date(2026, 6, 1), 12.31),  # jour d'effet compris
        (date(2026, 11, 30), 12.31),
        (date(2026, 12, 1), 12.51),
        (date(2025, 7, 1), 11.88),
    ],
)
def test_smic_en_vigueur_a_la_creation(created_on, expected):
    assert minimum_hourly_wage(created_on, "75") == expected


def test_smic_de_mayotte():
    assert minimum_hourly_wage(date(2026, 12, 5), "976") == 9.71
    assert minimum_hourly_wage(date(2026, 7, 1), "976") == 9.56


def test_sans_date_dernier_smic_connu():
    assert minimum_hourly_wage(None, None) == 12.51


def test_avant_la_table_plus_ancien_smic():
    assert minimum_hourly_wage(date(2020, 1, 1), "13") == 11.65


@pytest.mark.parametrize(
    ("value", "expected"),
    [("2026-10-29T11:32:51.381Z", date(2026, 10, 29)), (None, None), ("", None), ("hier", None), (20261029, None)],
)
def test_date_de_creation_lue(value, expected):
    assert parse_creation_date(value) == expected
