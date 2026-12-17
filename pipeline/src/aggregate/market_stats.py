"""Statistiques quotidiennes par métier et par département.

    python -m src.aggregate.market_stats

Tâche du DAG lancée après la normalisation. Photographie le marché du jour
dans `market_stats_daily`, une ligne par (jour, niveau, métier, département) :

| `level`            | `romeCode` | `departementCode` |
|--------------------|------------|-------------------|
| `national`         | `None`     | `None`            |
| `rome`             | code       | `None`            |
| `departement`      | `None`     | code              |
| `rome_departement` | code       | code              |

Une offre sans code ROME ou sans département (lieu connu seulement à la
région ou au pays, étranger) compte au niveau national et dans la case
`UNKNOWN` du niveau concerné : les quatre niveaux restent additifs.

Chaque ligne contient :

- **nombre d'offres** : `openOffers` (stock ouvert au moment du calcul),
  `newOffers` (vues pour la première fois dans la fenêtre), `closedOffers`
  (fermées par la collecte dans la fenêtre). La fenêtre va du calcul de la
  photographie précédente à celui-ci (24 h d'ordinaire) : jours manqués ou
  relances, chaque entrée et chaque sortie est comptée une fois et une seule ;
- **ancienneté** : `age`, âge des offres ouvertes en jours (photographie moins
  `dateCreation`), et `lifetime`, durée de vie des offres fermées dans la
  fenêtre (`lastSeenAt` moins `dateCreation` : la dernière fois que l'API la
  montrait, et non `closedAt`, daté jusqu'à deux balayages plus tard, cf.
  collect/close_offers) ;
- **salaire** : brut annuel temps plein des offres ouvertes (cf. salary_value).

Chaque distribution donne effectif, médiane, 1er et 3e quartiles ; rien n'est
masqué ici. Le seuil d'effectif sous lequel une médiane n'est pas publiée
appartient au backend (`salary-policy.ts`).

**Rejouable.** Relancer le même jour remplace les lignes de ce jour. Un
balayage incomplet ne bloque pas le calcul : les offres non revues restent
ouvertes, le stock reste plausible ; la ligne porte `scanComplete: false`.
"""
import logging
import statistics
import sys
import uuid
from array import array
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from pymongo import ASCENDING, DESCENDING
from pymongo.database import Database

from src.refine.salary_value import comparable_salary
from src.clock import naive_utc_now
from src.collect.close_offers import FULL_SCAN
from src.collect.store import CLOSED, OPEN
from src.refine.regions import DEPARTEMENT_NAMES
from src.sources import FRANCE_TRAVAIL_ONLY

log = logging.getLogger(__name__)

MARKET_STATS = "market_stats"
COLLECTION = "market_stats_daily"

LEVEL_NATIONAL = "national"
LEVEL_ROME = "rome"
LEVEL_DEPARTEMENT = "departement"
LEVEL_ROME_DEPARTEMENT = "rome_departement"
UNKNOWN = "unknown"

# Jour d'une photographie : date du début du balayage, à l'heure de Paris (le
# DAG tourne à 02:30 heure de Paris : le jour du calendrier français).
PHOTO_TIMEZONE = ZoneInfo("Europe/Paris")
# Fenêtre des flux pour la toute première photographie : la périodicité du DAG.
DEFAULT_WINDOW = timedelta(days=1)
# Âge au-delà duquel une offre ouverte est dite ancienne, en jours : un mois
# en ligne sans être pourvue signale un poste difficile à pourvoir.
OLD_OFFER_AGE_DAYS = 30
SECONDS_PER_DAY = 86_400
# Lecture des offres par lots : assez pour amortir les allers-retours.
BATCH_SIZE = 5000

PROJECTION = {
    "status": 1,
    "firstSeenAt": 1,
    "lastSeenAt": 1,
    "closedAt": 1,
    "payload.romeCode": 1,
    "payload.romeLibelle": 1,
    "payload.dateCreation": 1,
    "normalized.location.departementCode": 1,
    "normalized.salary": 1,
}


@dataclass(frozen=True)
class OfferFacts:
    """Ce qu'une offre apporte à la photographie du jour."""

    rome_code: str
    rome_label: str | None
    departement_code: str
    is_open: bool
    is_new: bool
    is_closed: bool
    age_days: float | None
    lifetime_days: float | None
    salary: float | None


def parse_api_date(value: object) -> datetime | None:
    """Date de l'API (`2026-12-01T08:15:00.000Z` ou sans millièmes) en UTC naïf ; `None` si illisible."""
    if not isinstance(value, str) or len(value) < 19:
        return None
    try:
        return datetime.strptime(value[:19], "%Y-%m-%dT%H:%M:%S")
    except ValueError:
        return None


def days_between(start: datetime | None, end: datetime | None) -> float | None:
    """Durée en jours (jamais négative : horloges décalées), `None` si une borne manque."""
    if start is None or end is None:
        return None
    return max((end - start).total_seconds(), 0) / SECONDS_PER_DAY


def offer_facts(offer: dict, as_of: datetime, window_start: datetime) -> OfferFacts:
    """Fonction pure : une offre de `offers` (projetée par `PROJECTION`) vue par la photographie."""
    payload = offer.get("payload") or {}
    normalized = offer.get("normalized") or {}
    created = parse_api_date(payload.get("dateCreation"))
    is_open = offer.get("status") == OPEN
    closed_at = offer.get("closedAt")
    is_closed = offer.get("status") == CLOSED and closed_at is not None and closed_at > window_start
    first_seen = offer.get("firstSeenAt")
    return OfferFacts(
        rome_code=payload.get("romeCode") or UNKNOWN,
        rome_label=payload.get("romeLibelle") or None,
        departement_code=(normalized.get("location") or {}).get("departementCode") or UNKNOWN,
        is_open=is_open,
        is_new=first_seen is not None and first_seen > window_start,
        is_closed=is_closed,
        age_days=days_between(created, as_of) if is_open else None,
        lifetime_days=days_between(created, offer.get("lastSeenAt")) if is_closed else None,
        salary=comparable_salary(normalized.get("salary")) if is_open else None,
    )


def cell_keys(facts: OfferFacts) -> list[tuple[str, str | None, str | None]]:
    """Les quatre cases (niveau, métier, département) où compte une offre."""
    return [
        (LEVEL_NATIONAL, None, None),
        (LEVEL_ROME, facts.rome_code, None),
        (LEVEL_DEPARTEMENT, None, facts.departement_code),
        (LEVEL_ROME_DEPARTEMENT, facts.rome_code, facts.departement_code),
    ]


def distribution(values: Iterable[float]) -> dict:
    """Effectif, médiane et quartiles (méthode « inclusive », interpolation linéaire), arrondis au dixième."""
    ordered = sorted(values)
    if not ordered:
        return {"sampleSize": 0, "median": None, "q1": None, "q3": None}
    if len(ordered) == 1:
        q1 = median = q3 = ordered[0]
    else:
        q1, median, q3 = statistics.quantiles(ordered, n=4, method="inclusive")
    return {"sampleSize": len(ordered), "median": round(median, 1), "q1": round(q1, 1), "q3": round(q3, 1)}


class CellAccumulator:
    """Totaux et échantillons d'une case ; `array` garde la mémoire basse sur le stock national."""

    def __init__(self) -> None:
        self.open_offers = 0
        self.new_offers = 0
        self.closed_offers = 0
        self.old_offers = 0
        self.rome_label: str | None = None
        self.ages = array("d")
        self.lifetimes = array("d")
        self.salaries = array("d")

    def add(self, facts: OfferFacts) -> None:
        self.open_offers += facts.is_open
        self.new_offers += facts.is_new
        self.closed_offers += facts.is_closed
        if self.rome_label is None:
            self.rome_label = facts.rome_label
        if facts.age_days is not None:
            self.ages.append(facts.age_days)
            self.old_offers += facts.age_days > OLD_OFFER_AGE_DAYS
        if facts.lifetime_days is not None:
            self.lifetimes.append(facts.lifetime_days)
        if facts.salary is not None:
            self.salaries.append(facts.salary)

    def figures(self) -> dict:
        age = distribution(self.ages)
        age["over30DaysShare"] = round(self.old_offers / len(self.ages), 3) if self.ages else None
        salary = distribution(self.salaries)
        for key in ("median", "q1", "q3"):
            salary[key] = None if salary[key] is None else round(salary[key])
        return {
            "openOffers": self.open_offers,
            "newOffers": self.new_offers,
            "closedOffers": self.closed_offers,
            "age": age,
            "lifetime": distribution(self.lifetimes),
            "salary": salary,
        }


def compute_rows(offers: Iterable[dict], as_of: datetime, window_start: datetime) -> list[dict]:
    """Fonction pure : les lignes de la photographie, sans les champs communs du jour."""
    cells: dict[tuple, CellAccumulator] = {}
    for offer in offers:
        facts = offer_facts(offer, as_of, window_start)
        if not (facts.is_open or facts.is_closed):
            continue
        for key in cell_keys(facts):
            cells.setdefault(key, CellAccumulator()).add(facts)
    return [_row(key, cell) for key, cell in cells.items()]


def _row(key: tuple[str, str | None, str | None], cell: CellAccumulator) -> dict:
    level, rome_code, departement_code = key
    return {
        "level": level,
        "romeCode": rome_code,
        "romeLabel": cell.rome_label if rome_code not in (None, UNKNOWN) else None,
        "departementCode": departement_code,
        "departementName": DEPARTEMENT_NAMES.get(departement_code) if departement_code else None,
        **cell.figures(),
    }


def photo_date(scan_started_at: datetime) -> str:
    """Jour de la photographie (`AAAA-MM-JJ`) : début du balayage, heure de Paris."""
    return scan_started_at.replace(tzinfo=timezone.utc).astimezone(PHOTO_TIMEZONE).date().isoformat()


def row_id(date: str, row: dict) -> str:
    return f"{date}|{row['level']}|{row['romeCode'] or '*'}|{row['departementCode'] or '*'}"


def compute_market_stats(db: Database, now: datetime) -> dict:
    """Calcule et écrit la photographie du dernier balayage ; renvoie le résumé journalisé."""
    scan = db.ingestion_runs.find_one({"kind": FULL_SCAN}, sort=[("startedAt", DESCENDING)])
    if scan is None:
        raise RuntimeError("aucun balayage dans ingestion_runs : rien à photographier")
    as_of = scan["startedAt"]
    date = photo_date(as_of)
    window_start = _window_start(db, date, now)
    run_id = f"{MARKET_STATS}-{now:%Y%m%dT%H%M%S}-{uuid.uuid4().hex[:6]}"
    db.ingestion_runs.insert_one({"_id": run_id, "kind": MARKET_STATS, "startedAt": now, "date": date})

    cursor = db.offers.find(
        {"$or": [{"status": OPEN}, {"status": CLOSED, "closedAt": {"$gt": window_start}}], **FRANCE_TRAVAIL_ONLY},
        PROJECTION,
        batch_size=BATCH_SIZE,
    )
    rows = compute_rows(cursor, as_of, window_start)
    common = {
        "date": date,
        "asOf": as_of,
        "computedAt": now,
        "windowStart": window_start,
        "scanId": scan["_id"],
        "scanComplete": bool(scan.get("complete")),
    }
    documents = [{"_id": row_id(date, row), **common, **row} for row in rows]
    db[COLLECTION].delete_many({"date": date})
    if documents:
        db[COLLECTION].insert_many(documents, ordered=False)

    national = next((row for row in rows if row["level"] == LEVEL_NATIONAL), None)
    summary = {
        "date": date,
        "scanComplete": common["scanComplete"],
        "rows": len(documents),
        "openOffers": national["openOffers"] if national else 0,
        "newOffers": national["newOffers"] if national else 0,
        "closedOffers": national["closedOffers"] if national else 0,
    }
    db.ingestion_runs.update_one({"_id": run_id}, {"$set": summary | {"finishedAt": naive_utc_now()}})
    return summary | {"runId": run_id}


def _window_start(db: Database, date: str, now: datetime) -> datetime:
    """Fin de la fenêtre précédente : calcul de la dernière photographie d'un jour antérieur."""
    previous = db.ingestion_runs.find_one(
        {"kind": MARKET_STATS, "date": {"$lt": date}, "finishedAt": {"$exists": True}},
        sort=[("startedAt", DESCENDING)],
    )
    return previous["startedAt"] if previous else now - DEFAULT_WINDOW


def ensure_indexes(db: Database) -> None:
    """Index des lectures du backend ; sans effet s'ils existent déjà.

    La sélection des offres fermées dans la fenêtre s'appuie sur l'index
    `status_closedAt` de `offers`, créé par le backend (shared/infrastructure/mongo/indexes.ts).
    """
    for scope in ("romeCode", "departementCode"):
        db[COLLECTION].create_index([("level", ASCENDING), (scope, ASCENDING), ("date", ASCENDING)])
    db[COLLECTION].create_index([("level", ASCENDING), ("date", ASCENDING)])


def main() -> int:
    from src.database import open_database

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    with open_database() as db:
        ensure_indexes(db)
        summary = compute_market_stats(db, naive_utc_now())
    log.info(
        "statistiques %s du %s : %d lignes ; %d offres ouvertes, %d nouvelles, %d fermées ; balayage complet : %s",
        summary["runId"],
        summary["date"],
        summary["rows"],
        summary["openOffers"],
        summary["newOffers"],
        summary["closedOffers"],
        summary["scanComplete"],
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
