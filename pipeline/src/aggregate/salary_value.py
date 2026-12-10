"""Salaire d'une offre retenu pour les statistiques.

Le salaire comparé est le **brut annuel équivalent temps plein** (35 h)
calculé par la normalisation (`normalized.salary.fullTimeAnnualMin/Max`,
cf. refine/salary.py) : le milieu de la fourchette quand le recruteur en
donne une, le montant seul sinon.

Propriétaire de la règle d'exclusion pour les statistiques quotidiennes
(`market_stats_daily`). Les écrans calculés à la demande par le backend
appliquent la même règle, réécrite en TypeScript dans
backend/src/modules/market/domain/salary-policy.ts : changer l'une impose de
changer l'autre.
"""
from src.refine.salary import (
    BASIS_GROSS,
    EURO,
    FLAG_BELOW_MINIMUM_WAGE,
    FLAG_IMPLAUSIBLY_HIGH,
    FLAG_MIN_ABOVE_MAX,
    STATUS_PARSED,
)

# Drapeaux de la normalisation qui écartent une offre du calcul :
# - `min_above_max` : fourchette incohérente, le milieu ne veut rien dire ;
# - `below_minimum_wage` : sous 95 % du SMIC temps plein, presque toujours un
#   temps partiel non déclaré ou une erreur de période ;
# - `implausibly_high` : erreur de saisie (zéros en trop, mauvaise période).
# `assumed_full_time` n'écarte pas l'offre : c'est une hypothèse, pas une anomalie.
EXCLUDED_SALARY_FLAGS = frozenset({FLAG_MIN_ABOVE_MAX, FLAG_BELOW_MINIMUM_WAGE, FLAG_IMPLAUSIBLY_HIGH})


def comparable_salary(salary: dict | None) -> float | None:
    """Brut annuel temps plein en euros, ou `None` si l'offre doit être écartée.

    Écartées : salaire non lu, hors euros, en net, sans équivalent temps plein
    (journalier, cachet), ou porteur d'un drapeau d'exclusion.
    """
    if not salary or salary.get("status") != STATUS_PARSED:
        return None
    if salary.get("currency") != EURO or salary.get("basis") != BASIS_GROSS:
        return None
    if EXCLUDED_SALARY_FLAGS.intersection(salary.get("flags") or []):
        return None
    low = _number(salary.get("fullTimeAnnualMin"))
    if low is None:
        return None
    high = _number(salary.get("fullTimeAnnualMax"))
    return low if high is None else (low + high) / 2


def _number(value: object) -> float | None:
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None
