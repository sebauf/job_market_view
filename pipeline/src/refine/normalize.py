"""Normalisation des offres : lieu, contrat, temps de travail, salaire, entreprise.

    python -m src.refine.normalize

Lit le `payload` (la dernière version de l'API) de chaque offre de `offers`
et écrit à côté, dans la même offre, un sous-document `normalized` :

    normalized: {
        version, sourceActualisation, normalizedAt,
        location:    {level, communeCode, departementCode, regionCode, latitude, ...},
        contract:    {code, category, permanent, durationDays, workStudy, ...},
        workingTime: {weeklyHours, fullTime, label},
        salary:      {status, period, declaredPeriod, min, max, annualMin, fullTimeAnnualMin, flags, ...},
        comparableSalary: {min, max, mid} | None,
        company:     {name, key, status, via, intermediary},
        dedupKey:    "intitulé|employeur|département" | None,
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
`salary`, `minimum_wage`, `company`) ; ce module ne fait que lire, appeler et écrire. Chaque passage est
journalisé dans `ingestion_runs` (`kind = "normalize"`) avec la répartition
des résultats : une hausse des salaires `unparsed` signale un nouveau format
de libellé côté France Travail ; la répartition des statuts d'entreprise
suit la part d'offres sans nom.

Toutes les sources passent par ici : Adzuna et Choisir le service public
écrivent leurs annonces au format France Travail (collect/partner_store).
`dedupKey` sert au rapprochement entre sources (refine/dedup_key,
refine/deduplicate).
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
from src.refine.company import normalize_company
from src.refine.contract import normalize_contract, normalize_working_time
from src.refine.dedup_key import dedup_key
from src.refine.geography import normalize_location
from src.refine.minimum_wage import minimum_hourly_wage, parse_creation_date
from src.refine.salary import SalaryContext, normalize_salary
from src.refine.salary_value import comparable_salary_range

log = logging.getLogger(__name__)

# À incrémenter à chaque changement d'une règle de normalisation : toutes les
# offres sont alors recalculées au passage suivant.
# 2 : ajout de `comparableSalary`.
# 3 : incohérences relevées sur la base de production (décembre 2026) —
#     période corrigée quand le montant la contredit (`period_corrected`),
#     fourchette trop large exclue (`range_too_wide`), montant seul d'un
#     commentaire lu comme mensuel (`assumed_period`), « 39 heures » n'est plus
#     une période horaire, toute l'alternance exclue (`work_study`), moins de
#     10 h par semaine signalé (`short_hours`), montant nul illisible, SMIC
#     daté selon la création de l'offre ; ajout de `company`. Les médianes
#     de `market_stats_daily` changent le jour du passage (pipeline/README.md).
# 4 : ajout de `dedupKey` (offres d'autres sources). Aucune règle de salaire,
#     de lieu ni de contrat ne change : pas de marche dans les séries.
NORMALIZATION_VERSION = 4
NORMALIZE = "normalize"
# Taille des lots d'écriture : assez pour amortir les allers-retours, assez
# peu pour garder la mémoire du Pod stable (≈ 1 000 offres de quelques Ko).
BATCH_SIZE = 1000


def normalize_offer(payload: dict) -> dict:
    """Les normalisations d'une offre ; fonction pure, ne lève pas sur une offre incomplète."""
    location = normalize_location(payload.get("lieuTravail"))
    contract = normalize_contract(payload)
    working_time = normalize_working_time(payload)
    salary_context = SalaryContext(
        weekly_hours=working_time["weeklyHours"],
        full_time=working_time["fullTime"],
        minimum_hourly_wage=minimum_hourly_wage(parse_creation_date(payload.get("dateCreation")), location["departementCode"]),
        work_study=contract["workStudy"],
    )
    salary = normalize_salary(payload.get("salaire"), salary_context)
    company = normalize_company(payload, contract["workStudy"])
    return {
        "location": location,
        "contract": contract,
        "workingTime": working_time,
        "salary": salary,
        "comparableSalary": comparable_salary_range(salary),
        "company": company,
        "dedupKey": dedup_key(payload.get("intitule"), company["key"], location["departementCode"]),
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
        self.company_statuses: Counter[str] = Counter()
        self.intermediaries = 0

    def add(self, normalized: dict) -> None:
        self.processed += 1
        self.location_levels[normalized["location"]["level"]] += 1
        self.contract_categories[normalized["contract"]["category"]] += 1
        salary = normalized["salary"]
        self.salary_statuses[salary["status"]] += 1
        self.salary_flags.update(salary.get("flags", []))
        company = normalized["company"]
        self.company_statuses[company["status"]] += 1
        self.intermediaries += company["intermediary"]

    def summary(self) -> dict:
        return {
            "processed": self.processed,
            "locationLevels": dict(self.location_levels),
            "contractCategories": dict(self.contract_categories),
            "salaryStatuses": dict(self.salary_statuses),
            "salaryFlags": dict(self.salary_flags),
            "companyStatuses": dict(self.company_statuses),
            "intermediaries": self.intermediaries,
        }


def main() -> int:
    from src.database import open_database

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    with open_database() as db:
        summary = normalize_offers(db, naive_utc_now())
    log.info(
        "normalisation %s : %d offres ; lieux %s ; contrats %s ; salaires %s ; anomalies %s ; entreprises %s",
        summary["runId"],
        summary["processed"],
        summary["locationLevels"],
        summary["contractCategories"],
        summary["salaryStatuses"],
        summary["salaryFlags"],
        summary["companyStatuses"],
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
