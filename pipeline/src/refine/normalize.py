"""Normalisation des offres : lieu, contrat, temps de travail, salaire.

    python -m src.refine.normalize

Lit le `payload` (la dernière version de l'API) de chaque offre de `offers`
et écrit à côté, dans la même offre, un sous-document `normalized` :

    normalized: {
        version, sourceActualisation, normalizedAt,
        location:    {level, communeCode, departementCode, regionCode, latitude, ...},
        contract:    {code, category, permanent, durationDays, workStudy, ...},
        workingTime: {weeklyHours, fullTime, label},
        salary:      {status, period, min, max, annualMin, fullTimeAnnualMin, flags, ...},
        comparableSalary: {min, max, mid} | None,
    }

`comparableSalary` est le salaire **exploitable** (brut annuel temps plein,
hors drapeaux d'exclusion, cf. refine/salary_value) : un champ plat, que le
backend filtre, compte et indexe sans connaître les règles.

**Incrémental et rejouable.** Ne sont traitées que les offres jamais
normalisées, celles dont l'API a publié une nouvelle version
(`dateActualisation` différente de `normalized.sourceActualisation`), et
toutes les offres si `NORMALIZATION_VERSION` a changé. Changer une règle =
incrémenter la version : la nuit suivante recalcule tout le stock, offres
fermées comprises (elles sont l'historique).

Les règles elles-mêmes sont des fonctions pures (`geography`, `contract`,
`salary`) ; ce module ne fait que lire, appeler et écrire. Chaque passage est
journalisé dans `ingestion_runs` (`kind = "normalize"`) avec la répartition
des résultats : une hausse des salaires `unparsed` signale un nouveau format
de libellé côté France Travail.
"""
import logging
import sys
import uuid
from collections import Counter
from collections.abc import Iterable
from datetime import datetime

from pymongo import UpdateOne
from pymongo.database import Database

from src.clock import naive_utc_now
from src.refine.contract import normalize_contract, normalize_working_time
from src.refine.geography import normalize_location
from src.refine.salary import MINIMUM_HOURLY_WAGE, MINIMUM_HOURLY_WAGE_MAYOTTE, normalize_salary
from src.refine.salary_value import comparable_salary_range

log = logging.getLogger(__name__)

# À incrémenter à chaque changement d'une règle de normalisation : toutes les
# offres sont alors recalculées au passage suivant.
# 2 : ajout de `comparableSalary`.
NORMALIZATION_VERSION = 2
NORMALIZE = "normalize"
# Taille des lots d'écriture : assez pour amortir les allers-retours, assez
# peu pour garder la mémoire du Pod stable (≈ 1 000 offres de quelques Ko).
BATCH_SIZE = 1000
MAYOTTE = "976"


def normalize_offer(payload: dict) -> dict:
    """Les quatre normalisations d'une offre ; fonction pure, ne lève pas sur une offre incomplète."""
    location = normalize_location(payload.get("lieuTravail"))
    working_time = normalize_working_time(payload)
    minimum_wage = MINIMUM_HOURLY_WAGE_MAYOTTE if location["departementCode"] == MAYOTTE else MINIMUM_HOURLY_WAGE
    salary = normalize_salary(payload.get("salaire"), working_time["weeklyHours"], working_time["fullTime"], minimum_wage)
    return {
        "location": location,
        "contract": normalize_contract(payload),
        "workingTime": working_time,
        "salary": salary,
        "comparableSalary": comparable_salary_range(salary),
    }


def stale_offers_filter(version: int) -> dict:
    """Offres à (re)normaliser : jamais faites, d'une autre version, ou actualisées depuis."""
    return {
        "$or": [
            {"normalized.version": {"$ne": version}},
            {
                "$expr": {
                    "$ne": [
                        {"$ifNull": ["$normalized.sourceActualisation", ""]},
                        {"$ifNull": ["$payload.dateActualisation", ""]},
                    ]
                }
            },
        ]
    }


def normalize_offers(db: Database, now: datetime, version: int = NORMALIZATION_VERSION) -> dict:
    """Normalise les offres en retard et journalise le passage ; renvoie le résumé enregistré.

    `version` n'est un paramètre que pour les tests : en production, c'est
    toujours `NORMALIZATION_VERSION`.
    """
    run_id = f"{NORMALIZE}-{now:%Y%m%dT%H%M%S}-{uuid.uuid4().hex[:6]}"
    db.ingestion_runs.insert_one({"_id": run_id, "kind": NORMALIZE, "startedAt": now, "version": version})
    stats = _NormalizationStats()
    cursor = db.offers.find(stale_offers_filter(version), {"payload": 1}, batch_size=BATCH_SIZE)
    for batch in _batches(cursor, BATCH_SIZE):
        updates = []
        for offer in batch:
            normalized = normalize_offer(offer["payload"])
            stats.add(normalized)
            updates.append(_normalized_update(offer, normalized, now, version))
        db.offers.bulk_write(updates, ordered=False)
    summary = stats.summary()
    db.ingestion_runs.update_one({"_id": run_id}, {"$set": summary | {"finishedAt": naive_utc_now()}})
    return summary | {"runId": run_id}


def _normalized_update(offer: dict, normalized: dict, now: datetime, version: int) -> UpdateOne:
    meta = {
        "version": version,
        "sourceActualisation": offer["payload"].get("dateActualisation"),
        "normalizedAt": now,
    }
    return UpdateOne({"_id": offer["_id"]}, {"$set": {"normalized": meta | normalized}})


def _batches(items: Iterable[dict], size: int) -> Iterable[list[dict]]:
    batch: list[dict] = []
    for item in items:
        batch.append(item)
        if len(batch) == size:
            yield batch
            batch = []
    if batch:
        yield batch


class _NormalizationStats:
    """Répartition des résultats d'un passage, pour surveiller la qualité."""

    def __init__(self) -> None:
        self.processed = 0
        self.location_levels: Counter[str] = Counter()
        self.contract_categories: Counter[str] = Counter()
        self.salary_statuses: Counter[str] = Counter()
        self.salary_flags: Counter[str] = Counter()

    def add(self, normalized: dict) -> None:
        self.processed += 1
        self.location_levels[normalized["location"]["level"]] += 1
        self.contract_categories[normalized["contract"]["category"]] += 1
        salary = normalized["salary"]
        self.salary_statuses[salary["status"]] += 1
        self.salary_flags.update(salary.get("flags", []))

    def summary(self) -> dict:
        return {
            "processed": self.processed,
            "locationLevels": dict(self.location_levels),
            "contractCategories": dict(self.contract_categories),
            "salaryStatuses": dict(self.salary_statuses),
            "salaryFlags": dict(self.salary_flags),
        }


def main() -> int:
    from src.database import open_database

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    with open_database() as db:
        summary = normalize_offers(db, naive_utc_now())
    log.info(
        "normalisation %s : %d offres ; lieux %s ; contrats %s ; salaires %s ; anomalies %s",
        summary["runId"],
        summary["processed"],
        summary["locationLevels"],
        summary["contractCategories"],
        summary["salaryStatuses"],
        summary["salaryFlags"],
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
