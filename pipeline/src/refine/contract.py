"""Normalisation du contrat : type, durée, alternance, temps de travail.

Champs de l'API lus, formes relevées (novembre 2026) :

    typeContrat                  "CDI", "CDD", "MIS", "SAI", "DIN", "LIB"...
    typeContratLibelle           "CDI", "CDD - 7 Jour(s)", "Intérim - 3 Mois",
                                 "Saisonnier - 4 Mois", (ancien) "Mission intérimaire - 5 Jour(s)"
    natureContrat                "Contrat travail", "Contrat apprentissage",
                                 "Cont. professionnalisation", "Emploi non salarié"...
    alternance                   true / false
    dureeTravailLibelle          "35H/semaine\\nTravail en journée",
                                 "Temps partiel - 24H/semaine\\n...", "39H Horaires normaux"
    dureeTravailLibelleConverti  "Temps plein" / "Temps partiel"

Le code `typeContrat` décide de la catégorie ; le libellé ne sert qu'à lire
la durée. Un code inconnu n'est pas une erreur : il est classé `other` et
gardé tel quel, pour être repéré dans le journal de normalisation.
"""
import re

from src.refine.text import fold, parse_decimal

CATEGORY_CDI = "cdi"
CATEGORY_CDD = "cdd"
CATEGORY_INTERIM = "interim"
CATEGORY_SEASONAL = "seasonal"
CATEGORY_SELF_EMPLOYED = "self_employed"
CATEGORY_OTHER = "other"
CATEGORY_UNKNOWN = "unknown"

# Référentiel `typesContrats` de l'API Offres d'emploi v2. `permanent` : le
# contrat est-il à durée indéterminée (None : pas un contrat de travail).
_CONTRACT_TYPES: dict[str, tuple[str, bool | None]] = {
    "CDI": (CATEGORY_CDI, True),
    "DIN": (CATEGORY_CDI, True),  # CDI intérimaire : CDI signé avec l'agence d'intérim
    "INT": (CATEGORY_CDI, True),  # CDI intermittent
    "CDD": (CATEGORY_CDD, False),
    "DDI": (CATEGORY_CDD, False),  # CDD d'insertion
    "DDT": (CATEGORY_CDD, False),  # CDD tremplin (entreprises adaptées)
    "MIS": (CATEGORY_INTERIM, False),  # mission intérimaire
    "TTI": (CATEGORY_INTERIM, False),  # contrat de travail temporaire d'insertion
    "SAI": (CATEGORY_SEASONAL, False),
    "LIB": (CATEGORY_SELF_EMPLOYED, None),  # profession libérale
    "FRA": (CATEGORY_SELF_EMPLOYED, None),  # franchise
    "CCE": (CATEGORY_SELF_EMPLOYED, None),  # profession commerciale
    "REP": (CATEGORY_SELF_EMPLOYED, None),  # reprise d'entreprise
}
INSERTION_CODES = frozenset({"DDI", "DDT", "TTI"})
# Mots de `natureContrat` qui signalent une alternance, quand le booléen manque.
WORK_STUDY_NATURES = ("apprentissage", "professionnalisation")

# Durée moyenne d'un mois : 365,25 / 12 jours (calendrier grégorien).
DAYS_PER_MONTH = 365.25 / 12
DAYS_PER_YEAR = 365.25
_DAYS_PER_UNIT = {"day": 1.0, "month": DAYS_PER_MONTH, "year": DAYS_PER_YEAR}
_UNIT_BY_WORD = {"jour": "day", "mois": "month", "an": "year"}
# « CDD - 7 Jour(s) », « Intérim - 3 Mois », « CDD - 1 An(s) ».
_DURATION = re.compile(r"-\s*(\d+(?:[.,]\d+)?)\s*(jour|mois|an)", re.IGNORECASE)

# Durée légale hebdomadaire du travail à temps complet (code du travail, art. L3121-27).
LEGAL_WEEKLY_HOURS = 35.0
# Au-delà, une durée hebdomadaire est une erreur de saisie : 48 h est le
# maximum légal sur une semaine (art. L3121-20), 60 h laisse de la marge aux
# dérogations.
MAX_PLAUSIBLE_WEEKLY_HOURS = 60.0
FULL_TIME_LABEL = "temps plein"
PART_TIME_LABEL = "temps partiel"
# « 35H/semaine », « 24H30/semaine », « 39H Horaires normaux ».
_WEEKLY_HOURS = re.compile(r"(\d{1,2})\s*H\s*(\d{2})?", re.IGNORECASE)


def normalize_contract(offer: dict) -> dict:
    """Type, durée et alternance du contrat d'une offre (payload de l'API)."""
    code = (offer.get("typeContrat") or "").strip().upper() or None
    category, permanent = _CONTRACT_TYPES.get(code, (CATEGORY_OTHER, None)) if code else (CATEGORY_UNKNOWN, None)
    label = offer.get("typeContratLibelle")
    duration_value, duration_unit = parse_duration(label)
    return {
        "code": code,
        "label": label,
        "category": category,
        "permanent": permanent,
        "insertion": code in INSERTION_CODES,
        "workStudy": is_work_study(offer.get("alternance"), offer.get("natureContrat")),
        "nature": offer.get("natureContrat"),
        "durationValue": duration_value,
        "durationUnit": duration_unit,
        "durationDays": _duration_days(duration_value, duration_unit),
    }


def parse_duration(label: str | None) -> tuple[float | None, str | None]:
    """Durée annoncée dans le libellé du contrat : (7, "day"), (3, "month") ou (None, None)."""
    match = _DURATION.search(label or "")
    if not match:
        return None, None
    return parse_decimal(match.group(1)), _UNIT_BY_WORD[fold(match.group(2))]


def is_work_study(alternance: object, nature: str | None) -> bool:
    """Apprentissage ou professionnalisation : le booléen de l'API, sinon la nature du contrat."""
    if isinstance(alternance, bool):
        return alternance
    folded = fold(nature or "")
    return any(word in folded for word in WORK_STUDY_NATURES)


def normalize_working_time(offer: dict) -> dict:
    """Temps plein ou partiel, et heures hebdomadaires quand l'offre les donne."""
    label = offer.get("dureeTravailLibelle")
    weekly_hours = parse_weekly_hours(label)
    return {
        "label": label,
        "weeklyHours": weekly_hours,
        "fullTime": _is_full_time(offer.get("dureeTravailLibelleConverti"), weekly_hours),
    }


def parse_weekly_hours(label: str | None) -> float | None:
    """« 35H/semaine » → 35.0 ; « 24H30/semaine » → 24.5 ; None si absent ou invraisemblable."""
    match = _WEEKLY_HOURS.search(label or "")
    if not match:
        return None
    hours = int(match.group(1)) + int(match.group(2) or 0) / 60
    return hours if 0 < hours <= MAX_PLAUSIBLE_WEEKLY_HOURS else None


def _is_full_time(converted_label: str | None, weekly_hours: float | None) -> bool | None:
    folded = fold(converted_label or "")
    if folded == FULL_TIME_LABEL:
        return True
    if folded == PART_TIME_LABEL:
        return False
    return None if weekly_hours is None else weekly_hours >= LEGAL_WEEKLY_HOURS


def _duration_days(value: float | None, unit: str | None) -> int | None:
    if value is None or unit is None:
        return None
    return round(value * _DAYS_PER_UNIT[unit])
