"""Profil des offres par métier : compétences, qualités, permis, langues, horaires, expérience.

    python -m src.aggregate.job_profiles

Tâche du DAG lancée après la normalisation, à côté de `market_stats`.
Photographie, sur les offres **ouvertes** du dernier balayage, ce que les
employeurs demandent pour chaque métier ROME (et pour la France entière, sous
`romeCode = "*"`) : une ligne par (jour, métier) dans `job_profiles_daily`.

    {_id: "2026-12-11|M1805", date, asOf, computedAt, romeCode, romeLabel,
     openOffers,                      # offres ouvertes du métier
     offersWith: {skills: 812, …},    # offres qui citent au moins un élément du genre
     items: {skills: [{key, label, offers, required}], qualities: […], …}}

`offers` compte les offres qui citent l'élément, `required` celles qui
l'exigent. Seuls les `TOP_ITEMS[genre]` éléments les plus cités sont gardés.
Les parts (élément ÷ offres ouvertes) et leur masquage sous un effectif
minimal appartiennent au backend.

**Conservation.** Les tendances (« en hausse sur 90 jours ») ont besoin du
passé, mais une ligne par métier et par jour pèserait des Go par an : on garde
tout sur `DAILY_RETENTION_DAYS`, puis seulement le premier jour de chaque mois.

**Rejouable.** Relancer le même jour remplace les lignes de ce jour.
"""
import logging
import sys
import uuid
from collections import Counter
from collections.abc import Iterable
from datetime import date as Date, datetime, timedelta

from pymongo import ASCENDING, DESCENDING
from pymongo.database import Database

from src.aggregate.market_stats import UNKNOWN, photo_date
from src.clock import naive_utc_now
from src.collect.close_offers import FULL_SCAN
from src.collect.store import OPEN
from src.refine.requirements import (
    KIND_EXPERIENCE,
    KIND_LANGUAGE,
    KIND_LICENCE,
    KIND_QUALITY,
    KIND_SCHEDULE,
    KIND_SKILL,
    KINDS,
    offer_requirements,
)
from src.sources import FRANCE_TRAVAIL_ONLY

log = logging.getLogger(__name__)

JOB_PROFILES = "job_profiles"
COLLECTION = "job_profiles_daily"
ALL_JOBS = "*"

# Éléments gardés par genre et par métier : de quoi afficher un palmarès de
# dix et repérer les éléments qui montent juste en dessous, sans grossir la
# ligne (≈ 4 Ko). Les genres courts (expérience : 3 valeurs) sont complets.
TOP_ITEMS = {
    KIND_SKILL: 30,
    KIND_QUALITY: 15,
    KIND_LICENCE: 10,
    KIND_LANGUAGE: 10,
    KIND_SCHEDULE: 15,
    KIND_EXPERIENCE: 3,
}
# Toutes les photographies sont gardées 120 jours : la tendance compare à
# 90 jours plus tôt, avec un mois de marge pour les nuits manquées.
DAILY_RETENTION_DAYS = 120
BATCH_SIZE = 5000

PROJECTION = {
    "payload.romeCode": 1,
    "payload.romeLibelle": 1,
    "payload.competences": 1,
    "payload.qualitesProfessionnelles": 1,
    "payload.permis": 1,
    "payload.langues": 1,
    "payload.experienceExige": 1,
    "payload.dureeTravailLibelle": 1,
}


class ProfileAccumulator:
    """Comptes d'un métier : offres ouvertes, puis par genre et par clé."""

    def __init__(self) -> None:
        self.open_offers = 0
        self.rome_label: str | None = None
        self.offers_with: Counter[str] = Counter()
        self.counts: dict[str, Counter[str]] = {kind: Counter() for kind in KINDS}
        self.required: dict[str, Counter[str]] = {kind: Counter() for kind in KINDS}
        self.labels: dict[str, dict[str, str]] = {kind: {} for kind in KINDS}

    def add(self, requirements: dict[str, list[dict]], rome_label: str | None) -> None:
        self.open_offers += 1
        if self.rome_label is None:
            self.rome_label = rome_label
        for kind, items in requirements.items():
            if items:
                self.offers_with[kind] += 1
            for item in items:
                self.counts[kind][item["key"]] += 1
                self.required[kind][item["key"]] += item["required"]
                self.labels[kind].setdefault(item["key"], item["label"])

    def figures(self) -> dict:
        return {
            "openOffers": self.open_offers,
            "offersWith": {kind: self.offers_with[kind] for kind in KINDS},
            "items": {kind: self._top(kind) for kind in KINDS},
        }

    def _top(self, kind: str) -> list[dict]:
        # Ordre stable à effectif égal : par libellé, pour que deux calculs du même jour coïncident.
        ranked = sorted(self.counts[kind].items(), key=lambda pair: (-pair[1], self.labels[kind][pair[0]]))
        return [
            {"key": key, "label": self.labels[kind][key], "offers": count, "required": self.required[kind][key]}
            for key, count in ranked[: TOP_ITEMS[kind]]
        ]


def compute_profiles(offers: Iterable[dict]) -> list[dict]:
    """Fonction pure : une ligne par métier (et une pour la France entière) sur des offres ouvertes."""
    cells: dict[str, ProfileAccumulator] = {}
    for offer in offers:
        payload = offer.get("payload") or {}
        requirements = offer_requirements(payload)
        rome_label = payload.get("romeLibelle") or None
        for rome_code in (ALL_JOBS, payload.get("romeCode") or UNKNOWN):
            cells.setdefault(rome_code, ProfileAccumulator()).add(requirements, rome_label)
    return [
        {
            "romeCode": rome_code,
            "romeLabel": None if rome_code in (ALL_JOBS, UNKNOWN) else cell.rome_label,
            **cell.figures(),
        }
        for rome_code, cell in cells.items()
    ]


def dates_to_purge(dates: Iterable[str], today: str, retention_days: int = DAILY_RETENTION_DAYS) -> list[str]:
    """Fonction pure : jours plus vieux que la rétention, sauf le premier de chaque mois."""
    limit = (Date.fromisoformat(today) - timedelta(days=retention_days)).isoformat()
    return sorted(day for day in set(dates) if day < limit and not day.endswith("-01"))


def compute_job_profiles(db: Database, now: datetime) -> dict:
    """Calcule et écrit le profil des offres du dernier balayage ; renvoie le résumé journalisé."""
    scan = db.ingestion_runs.find_one({"kind": FULL_SCAN}, sort=[("startedAt", DESCENDING)])
    if scan is None:
        raise RuntimeError("aucun balayage dans ingestion_runs : rien à photographier")
    as_of = scan["startedAt"]
    date = photo_date(as_of)
    run_id = f"{JOB_PROFILES}-{now:%Y%m%dT%H%M%S}-{uuid.uuid4().hex[:6]}"
    db.ingestion_runs.insert_one({"_id": run_id, "kind": JOB_PROFILES, "startedAt": now, "date": date})

    cursor = db.offers.find({"status": OPEN, **FRANCE_TRAVAIL_ONLY}, PROJECTION, batch_size=BATCH_SIZE)
    rows = compute_profiles(cursor)
    common = {"date": date, "asOf": as_of, "computedAt": now, "scanId": scan["_id"]}
    documents = [{"_id": f"{date}|{row['romeCode']}", **common, **row} for row in rows]
    db[COLLECTION].delete_many({"date": date})
    if documents:
        db[COLLECTION].insert_many(documents, ordered=False)
    purged = dates_to_purge(db[COLLECTION].distinct("date"), date)
    if purged:
        db[COLLECTION].delete_many({"date": {"$in": purged}})

    national = next((row for row in rows if row["romeCode"] == ALL_JOBS), None)
    summary = {
        "date": date,
        "rows": len(documents),
        "openOffers": national["openOffers"] if national else 0,
        "offersWith": national["offersWith"] if national else {},
        "purgedDates": len(purged),
    }
    db.ingestion_runs.update_one({"_id": run_id}, {"$set": summary | {"finishedAt": naive_utc_now()}})
    return summary | {"runId": run_id}


def ensure_indexes(db: Database) -> None:
    """Index de la lecture du backend (un métier, ses jours) ; sans effet s'il existe."""
    db[COLLECTION].create_index([("romeCode", ASCENDING), ("date", ASCENDING)])


def main() -> int:
    from src.database import open_database

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    with open_database() as db:
        ensure_indexes(db)
        summary = compute_job_profiles(db, naive_utc_now())
    # Remplissage par genre : un genre à 0 signale un champ que l'API ne rend plus.
    log.info(
        "profils %s du %s : %d lignes, %d offres ouvertes ; offres par genre renseigné %s ; %d jours purgés",
        summary["runId"],
        summary["date"],
        summary["rows"],
        summary["openOffers"],
        summary["offersWith"],
        summary["purgedDates"],
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
