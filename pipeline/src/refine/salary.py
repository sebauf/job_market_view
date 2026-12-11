"""Normalisation du salaire : fourchette, période, devise, montant annuel brut.

## Ce que donne l'API

`salaire.libelle` est généré par France Travail à partir du formulaire du
recruteur, qui saisit un montant **brut**. Formes relevées (novembre 2026) :

    "Horaire de 12.31 Euros"
    "Horaire de 12.51 Euros à 13.0 Euros"
    "Mensuel de 1867.02 Euros à 2250.0 Euros"
    "Annuel de 26400,00 Euros sur 12 mois"           (forme ancienne)
    "Annuel de 25000.0 Euros - Sur 13 mois"          (le commentaire suit le tiret)
    "Mensuel de 2000.0 Euros - selon expérience"
    "Cachet de 50000,00 Euros à 55000,00 Euros"      (spectacle : par représentation)

Sans libellé, `salaire.commentaire` est un texte libre (« Selon profil »,
« 35 à 40 k€ brut annuel », « 2000€ net/mois ») : il est lu en second, avec
des règles plus prudentes, et le résultat porte `source = "comment"`.

## Ce qui est calculé

- `min`, `max` : la fourchette dans la période annoncée (un montant seul donne
  min = max).
- `annualMin`, `annualMax` : le brut annuel **tel que versé** (un temps partiel
  reste un temps partiel). Mensuel × nombre de mois (12 par défaut, 13 si
  « sur 13 mois ») ; horaire × heures hebdomadaires × 52 / 12 × 12.
- `fullTimeAnnualMin`, `fullTimeAnnualMax` : l'**équivalent temps plein**
  (base 35 h), la seule mesure comparable entre offres pour suivre les
  salaires d'un métier. Quand le temps de travail n'est pas connu, le temps
  plein est supposé et le drapeau `assumed_full_time` le dit.
- `flags` : anomalies repérées, jamais corrigées en silence. L'agrégation
  choisit d'exclure ou non (cf. salary_value.EXCLUDED_SALARY_FLAGS).

## Les deux seules corrections (normalisation v3)

Chacune porte un drapeau, pour rester visible et réversible :

- **Période corrigée** (`period_corrected`) : un montant qui ne peut pas
  appartenir à la période annoncée (« Mensuel de 12.31 Euros », « Annuel de
  2200.0 Euros », « Mensuel de 30000.0 Euros à 36000.0 Euros ») est relu dans
  la période que son ordre de grandeur désigne sans ambiguïté
  (`PERIOD_CORRECTIONS`) ; libellé en euros seulement, jamais un
  commentaire libre. La période saisie reste dans `declaredPeriod`. Les
  contrôles SMIC et plafond s'appliquent ensuite à la période corrigée.
- **Période supposée** (`assumed_period`) : un commentaire libre sans mot de
  période qui ne cite qu'un montant entre 1 000 et 10 000 € (« 1550€ net »)
  est lu comme mensuel (cf. `parse_salary_text`).

Les montants journaliers et les cachets ne sont pas annualisés : le nombre de
jours ou de représentations n'est pas connu.
"""
import re
from dataclasses import dataclass

from src.refine.minimum_wage import MINIMUM_HOURLY_WAGES
from src.refine.text import fold, parse_decimal

STATUS_PARSED = "parsed"
STATUS_ABSENT = "absent"
STATUS_UNPARSED = "unparsed"

SOURCE_LABEL = "label"
SOURCE_COMMENT = "comment"

PERIOD_ANNUAL = "annual"
PERIOD_MONTHLY = "monthly"
PERIOD_WEEKLY = "weekly"
PERIOD_DAILY = "daily"
PERIOD_HOURLY = "hourly"
PERIOD_PER_PERFORMANCE = "per_performance"

BASIS_GROSS = "gross"
BASIS_NET = "net"

FLAG_MIN_ABOVE_MAX = "min_above_max"
FLAG_BELOW_MINIMUM_WAGE = "below_minimum_wage"
FLAG_IMPLAUSIBLY_HIGH = "implausibly_high"
FLAG_ASSUMED_FULL_TIME = "assumed_full_time"
FLAG_PERIOD_CORRECTED = "period_corrected"
FLAG_RANGE_TOO_WIDE = "range_too_wide"
FLAG_ASSUMED_PERIOD = "assumed_period"
FLAG_WORK_STUDY = "work_study"
FLAG_SHORT_HOURS = "short_hours"

EURO = "EUR"

# Durée légale du temps complet (code du travail, art. L3121-27) et heures
# mensuelles correspondantes : 35 h × 52 semaines / 12 mois = 151,67 h.
LEGAL_WEEKLY_HOURS = 35.0
WEEKS_PER_YEAR = 52
HOURS_PER_MONTH = LEGAL_WEEKLY_HOURS * WEEKS_PER_YEAR / 12
MONTHS_PER_YEAR = 12

# Le SMIC est celui du jour de création de l'offre (table datée,
# minimum_wage.py). 5 % de tolérance couvrent les saisies approximatives
# (montant arrondi, SMIC mensuel calculé sur 151 h). Les alternants, payés
# légalement en pourcentage du SMIC, ne sont pas comparés au SMIC : ils
# portent `work_study` à la place.
MINIMUM_WAGE_TOLERANCE = 0.95
# Au-delà de 300 000 € brut annuel en équivalent temps plein, il s'agit le
# plus souvent d'une erreur de période (annuel saisi en mensuel). Estimation
# à confronter aux premières données réelles.
MAX_PLAUSIBLE_FULL_TIME_ANNUAL = 300_000.0
# Au-delà d'un maximum 3 fois supérieur au minimum, la fourchette ne dit plus
# rien du salaire : « Mensuel de 2000.0 Euros à 25000.0 Euros » donnait un
# milieu de 162 000 €/an. 1 750 offres en production (décembre 2026) ; les
# fourchettes ordinaires (grille, expérience) restent sous 1,5.
MAX_SALARY_RANGE_RATIO = 3.0
# Sous 10 h par semaine, l'équivalent temps plein multiplie le montant par
# plus de 3,5 : signalé pour suivi, sans exclusion (« 2H/semaine »). 4 033
# offres à salaire exploitable en production (décembre 2026).
SHORT_WEEKLY_HOURS = 10.0

# Plages de montants (en euros, bornes comprises) qui désignent une période
# sans ambiguïté. Relevées sur la base de production (décembre 2026) :
# - 9 à 100 € : un taux horaire (SMIC de Mayotte 9,71 € → taux élevés) ;
# - 1 000 à 10 000 € : un salaire mensuel (temps partiel → cadre) ;
# - 15 000 € et plus : un salaire annuel.
# Entre 100 et 1 000 €, et entre 10 000 et 15 000 €, rien n'est corrigé : un
# hebdomadaire, un mensuel de cadre dirigeant ou un annuel à temps très
# partiel y sont possibles.
HOURLY_AMOUNT_RANGE_EUR = (9.0, 100.0)
MONTHLY_AMOUNT_RANGE_EUR = (1_000.0, 10_000.0)
ANNUAL_AMOUNT_RANGE_EUR = (15_000.0, float("inf"))
# (période annoncée, plage du montant, période corrigée) ; offres concernées
# en production (décembre 2026) en commentaire.
PERIOD_CORRECTIONS = (
    (PERIOD_MONTHLY, HOURLY_AMOUNT_RANGE_EUR, PERIOD_HOURLY),  # 252 « Mensuel de 12.31 Euros »
    (PERIOD_ANNUAL, HOURLY_AMOUNT_RANGE_EUR, PERIOD_HOURLY),  # 746
    (PERIOD_ANNUAL, MONTHLY_AMOUNT_RANGE_EUR, PERIOD_MONTHLY),  # 342 « Annuel de 2200.0 Euros »
    (PERIOD_MONTHLY, ANNUAL_AMOUNT_RANGE_EUR, PERIOD_ANNUAL),  # 1 063
    (PERIOD_HOURLY, MONTHLY_AMOUNT_RANGE_EUR, PERIOD_MONTHLY),  # 143
    (PERIOD_HOURLY, ANNUAL_AMOUNT_RANGE_EUR, PERIOD_ANNUAL),  # 25
)
# Commentaire libre sans mot de période : un montant seul dans cette plage
# est lu comme mensuel (cf. parse_salary_text).
ASSUMED_MONTHLY_RANGE_EUR = MONTHLY_AMOUNT_RANGE_EUR

_PERIOD_BY_WORD = {
    "annuel": PERIOD_ANNUAL,
    "mensuel": PERIOD_MONTHLY,
    "hebdomadaire": PERIOD_WEEKLY,
    "journalier": PERIOD_DAILY,
    "horaire": PERIOD_HOURLY,
    "cachet": PERIOD_PER_PERFORMANCE,
}
_CURRENCY_BY_WORD = {"euro": EURO, "euros": EURO, "eur": EURO, "francs cfp": "XPF", "xpf": "XPF"}

_AMOUNT = r"\d[\d\s ]*(?:[.,]\d+)?"
# « <Période> de <min> <devise>[ à <max> <devise>][ sur <n> mois][ - <commentaire>] »
_LABEL = re.compile(
    rf"^\s*(?P<period>[^\W\d_]+)\s+de\s+(?P<min>{_AMOUNT})\s*(?P<currency>[^\W\d_][^\d-]*?)"
    rf"(?:\s*à\s*(?P<max>{_AMOUNT})\s*[^\d-]*?)?"
    rf"(?:\s*sur\s+(?P<months>\d+(?:[.,]\d+)?)\s*mois)?"
    rf"\s*(?:-\s*(?P<comment>.*))?$",
    re.IGNORECASE | re.DOTALL,
)
_MONTHS = re.compile(r"sur\s+(\d+(?:[.,]\d+)?)\s*mois", re.IGNORECASE)

# Texte libre : « 2 000 € », « 1.800,50€ », « 35k€ », « 12.31€/h ». Les milliers
# s'écrivent avec espace ou point (groupes de 3 chiffres exactement), les
# décimales avec virgule ou point (1 ou 2 chiffres).
_FREE_NUMBER = r"\d{1,3}(?:[  .]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?"
_FREE_UNIT = r"k\s*€|k\s*euros?|k\b|€|euros?"
_FREE_RANGE = re.compile(
    rf"(?P<min>{_FREE_NUMBER})\s*(?P<min_unit>{_FREE_UNIT})?\s*(?:à|-|–|et)\s*(?P<max>{_FREE_NUMBER})\s*(?P<unit>{_FREE_UNIT})",
    re.IGNORECASE,
)
_FREE_SINGLE = re.compile(rf"(?P<min>{_FREE_NUMBER})\s*(?P<unit>{_FREE_UNIT})", re.IGNORECASE)
# « heure(s) » seul n'est pas une période : « 2083 € brut pour 39 heures »,
# « mission de 3 heures » décrivent un temps de travail. Seules les formes
# « €/h », « /heure », « de l'heure », « par heure » et « horaire » en sont une.
_FREE_PERIODS = (
    (
        PERIOD_HOURLY,
        re.compile(r"/\s*h(?:eure)?\b|\bhoraire\b|\bde l['’]heure\b|\bpar heure\b", re.IGNORECASE),
    ),
    (PERIOD_MONTHLY, re.compile(r"\bmois\b|\bmensuel(?:le)?s?\b", re.IGNORECASE)),
    (PERIOD_ANNUAL, re.compile(r"\ban\b|\bans\b|\bannuel(?:le)?s?\b|/\s*an\b", re.IGNORECASE)),
)
_NET = re.compile(r"\bnet\b|\bnets\b|\bnette\b", re.IGNORECASE)
_GROSS = re.compile(r"\bbrut\b|\bbruts\b|\bbrute\b", re.IGNORECASE)
_THOUSANDS = 1000.0


@dataclass(frozen=True)
class SalaryContext:
    """Ce que le reste de l'offre dit de son salaire.

    `weekly_hours` et `full_time` viennent du temps de travail
    (contract.normalize_working_time), `work_study` du contrat ;
    `minimum_hourly_wage` dépend de la date de création et du territoire
    (minimum_wage.minimum_hourly_wage).
    """

    weekly_hours: float | None = None
    full_time: bool | None = None
    minimum_hourly_wage: float = MINIMUM_HOURLY_WAGES[-1][1]
    work_study: bool = False


def normalize_salary(salaire: dict | None, context: SalaryContext) -> dict:
    """Salaire normalisé d'une offre ; ne lève jamais."""
    salaire = salaire or {}
    label = (salaire.get("libelle") or "").strip()
    comment = (salaire.get("commentaire") or "").strip()
    base = {"label": label or None, "comment": comment or None}

    if label:
        parsed = parse_salary_label(label)
        if parsed is None:
            return base | {"status": STATUS_UNPARSED}
        months = parsed.pop("monthsPerYear") or _months_in(comment)
        parsed |= {"source": SOURCE_LABEL, "basis": BASIS_GROSS, "monthsPerYear": months}
    elif comment:
        parsed = parse_salary_text(comment)
        if parsed is None:
            has_amount = _FREE_SINGLE.search(comment) is not None
            return base | {"status": STATUS_UNPARSED if has_amount else STATUS_ABSENT}
        parsed |= {"source": SOURCE_COMMENT, "monthsPerYear": _months_in(comment)}
    else:
        return base | {"status": STATUS_ABSENT}

    return base | {"status": STATUS_PARSED} | _with_annual_amounts(parsed, context)


def parse_salary_label(label: str) -> dict | None:
    """Libellé structuré de l'API → période, devise, min, max, mois ; None si la forme est inconnue
    ou si un montant est nul ou négatif (« Mensuel de 0 Euros »)."""
    match = _LABEL.match(label)
    if not match:
        return None
    period = _PERIOD_BY_WORD.get(fold(match.group("period")))
    low = parse_decimal(match.group("min"))
    high = parse_decimal(match.group("max")) if match.group("max") else low
    if period is None or not _are_positive(low, high):
        return None
    months = match.group("months") or _months_in(match.group("comment") or "")
    return {
        "period": period,
        "currency": _currency(match.group("currency")),
        "min": low,
        "max": high,
        "monthsPerYear": parse_decimal(months) if isinstance(months, str) else months,
    }


def parse_salary_text(text: str) -> dict | None:
    """Texte libre → fourchette, période, devise, brut ou net, drapeaux ; None si un élément
    manque ou si un montant est nul ou négatif.

    La période vient d'un mot (heure, mois, an) ou de « k€ » (annuel). Une
    seule exception à « rien n'est deviné d'après l'ordre de grandeur »
    (normalisation v3) : sans mot de période, un **montant seul** entre
    1 000 et 10 000 € (« 1550€ net », « 1716.32 € brut + SEGUR : 238€ ») ne
    peut être qu'un mensuel ; il est lu ainsi, avec le drapeau
    `assumed_period`. Une fourchette sans période reste illisible. Deux
    périodes différentes dans le même texte (« 12 €/h soit 1 900 € par
    mois ») : la première citée gagne.
    """
    match = _FREE_RANGE.search(text) or _FREE_SINGLE.search(text)
    if not match:
        return None
    unit = fold(match.group("unit") or "")
    in_thousands = unit.startswith("k")
    multiplier = _THOUSANDS if in_thousands else 1.0
    is_single = match.re is _FREE_SINGLE
    low = _free_number(match.group("min"))
    high = low if is_single else _free_number(match.group("max"))
    if not _are_positive(low, high):
        return None
    low, high = low * multiplier, high * multiplier
    flags = []
    period = _first_period(text) or (PERIOD_ANNUAL if in_thousands else None)
    if period is None and is_single and _within(low, ASSUMED_MONTHLY_RANGE_EUR):
        period = PERIOD_MONTHLY
        flags.append(FLAG_ASSUMED_PERIOD)
    if period is None:
        return None
    is_net = _NET.search(text) is not None and _GROSS.search(text) is None
    return {
        "period": period,
        "currency": EURO,
        "basis": BASIS_NET if is_net else BASIS_GROSS,
        "min": low,
        "max": high,
        "flags": flags,
    }


def corrected_period(period: str, low: float, high: float) -> str | None:
    """Période que désigne sans ambiguïté une fourchette en euros saisie dans la
    mauvaise période (`PERIOD_CORRECTIONS`) ; None si la période annoncée est
    plausible ou si min et max ne tombent pas tous deux dans la même plage
    (« Mensuel de 12.6 Euros à 1911.0 Euros » n'est pas corrigé)."""
    for declared, amount_range, corrected in PERIOD_CORRECTIONS:
        if period == declared and _within(low, amount_range) and _within(high, amount_range):
            return corrected
    return None


def annual_amount(amount: float, period: str, months: float, weekly_hours: float | None) -> float | None:
    """Brut annuel tel que versé ; None si la période ne s'annualise pas ou si les heures manquent."""
    if period == PERIOD_ANNUAL:
        return amount
    if period == PERIOD_MONTHLY:
        return amount * months
    if period == PERIOD_WEEKLY:
        return amount * WEEKS_PER_YEAR
    if period == PERIOD_HOURLY and weekly_hours is not None:
        return amount * weekly_hours * WEEKS_PER_YEAR
    return None


def full_time_annual_amount(
    amount: float, period: str, months: float, weekly_hours: float | None, full_time: bool | None
) -> float | None:
    """Équivalent temps plein annuel (base 35 h) ; None si le temps partiel n'est pas chiffré."""
    if period == PERIOD_HOURLY:
        return amount * HOURS_PER_MONTH * MONTHS_PER_YEAR
    annual = annual_amount(amount, period, months, weekly_hours)
    if annual is None:
        return None
    if weekly_hours is not None:
        return annual * LEGAL_WEEKLY_HOURS / weekly_hours
    return annual if full_time is not False else None


def _with_annual_amounts(parsed: dict, context: SalaryContext) -> dict:
    flags = list(parsed.pop("flags", []))
    low, high = parsed["min"], parsed["max"]
    if low > high:
        low, high = high, low
        flags.append(FLAG_MIN_ABOVE_MAX)
    declared_period = period = parsed["period"]
    corrected = corrected_period(period, low, high) if _is_correctable(parsed) else None
    if corrected is not None:
        period = corrected
        flags.append(FLAG_PERIOD_CORRECTED)
    months = parsed["monthsPerYear"] or MONTHS_PER_YEAR
    weekly_hours, full_time = context.weekly_hours, context.full_time
    hours_for_annual = weekly_hours if weekly_hours is not None or full_time is False else LEGAL_WEEKLY_HOURS

    def annual(amount: float) -> float | None:
        return _rounded(annual_amount(amount, period, months, hours_for_annual))

    def full_time_annual(amount: float) -> float | None:
        return _rounded(full_time_annual_amount(amount, period, months, weekly_hours, full_time))

    full_time_min, full_time_max = full_time_annual(low), full_time_annual(high)
    if full_time_min is not None:
        flags += _plausibility_flags(full_time_min, full_time_max, parsed, context)
    if weekly_hours is None and full_time is None and (full_time_min is not None or annual(low) is not None):
        flags.append(FLAG_ASSUMED_FULL_TIME)
    flags += _offer_flags(low, high, context)
    return parsed | {
        "period": period,
        "declaredPeriod": declared_period,
        "min": low,
        "max": high,
        "monthsPerYear": months,
        "annualMin": annual(low),
        "annualMax": annual(high),
        "fullTimeAnnualMin": full_time_min,
        "fullTimeAnnualMax": full_time_max,
        "flags": flags,
    }


def _plausibility_flags(full_time_min: float, full_time_max: float, parsed: dict, context: SalaryContext) -> list[str]:
    """SMIC et plafond, sur le brut en euros seulement ; un alternant n'est pas comparé au SMIC."""
    if parsed["currency"] != EURO or parsed["basis"] != BASIS_GROSS:
        return []
    flags = []
    minimum_annual = context.minimum_hourly_wage * HOURS_PER_MONTH * MONTHS_PER_YEAR
    if not context.work_study and full_time_min < minimum_annual * MINIMUM_WAGE_TOLERANCE:
        flags.append(FLAG_BELOW_MINIMUM_WAGE)
    if full_time_max > MAX_PLAUSIBLE_FULL_TIME_ANNUAL:
        flags.append(FLAG_IMPLAUSIBLY_HIGH)
    return flags


def _offer_flags(low: float, high: float, context: SalaryContext) -> list[str]:
    """Drapeaux qui tiennent à la forme de la fourchette et au contrat, quelle que soit la devise."""
    flags = []
    if high > low * MAX_SALARY_RANGE_RATIO:
        flags.append(FLAG_RANGE_TOO_WIDE)
    if context.work_study:
        flags.append(FLAG_WORK_STUDY)
    if context.weekly_hours is not None and context.weekly_hours < SHORT_WEEKLY_HOURS:
        flags.append(FLAG_SHORT_HOURS)
    return flags


def _is_correctable(parsed: dict) -> bool:
    """Seul le libellé structuré, en euros, voit sa période corrigée.

    Dans le libellé, la période vient d'une liste déroulante : la mal choisir
    est l'erreur probable. Dans un commentaire libre, un mot de période près
    d'un montant décrit souvent autre chose (« prime annuelle de 1 500 € ») :
    corriger y ferait entrer de faux salaires. Hors euros (francs CFP), les
    plages ne veulent rien dire.
    """
    return parsed["source"] == SOURCE_LABEL and parsed["currency"] == EURO


def _within(amount: float, amount_range: tuple[float, float]) -> bool:
    low, high = amount_range
    return low <= amount <= high


def _are_positive(*amounts: float | None) -> bool:
    return all(amount is not None and amount > 0 for amount in amounts)


def _months_in(text: str) -> float | None:
    match = _MONTHS.search(text)
    return parse_decimal(match.group(1)) if match else None


def _first_period(text: str) -> str | None:
    found = [(match.start(), period) for period, pattern in _FREE_PERIODS if (match := pattern.search(text))]
    return min(found)[1] if found else None


def _free_number(text: str) -> float | None:
    """« 1.800,50 » → 1800.5 ; « 12.31 » → 12.31 : un point suivi de 3 chiffres sépare des milliers."""
    if re.fullmatch(r"\d{1,3}(?:[  .]\d{3})+(?:,\d{1,2})?", text):
        text = text.replace(".", "").replace(" ", "").replace(" ", "")
    return parse_decimal(text)


def _currency(raw: str) -> str:
    folded = fold(raw)
    return _CURRENCY_BY_WORD.get(folded, raw.strip())


def _rounded(value: float | None) -> float | None:
    return None if value is None else round(value, 2)
