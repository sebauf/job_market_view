"""Offres et demandeurs d'emploi par métier et département, selon France Travail.

    python -m src.collect.ft_market_stats

Recopie depuis l'API « Marché du travail » (francetravail.io) deux
indicateurs trimestriels, pour chaque couple métier ROME × département où
notre collecte a déjà vu au moins une offre (`market_stats_daily`, niveau
`rome_departement`) :

- `OFF_1` (`indicateur/stat-offres`, nomenclature `ORIGINEOFF`) : offres
  enregistrées dans le trimestre, celles de France Travail (`PE`) et toutes
  offres, partenaires compris (`TOFF`), plus leur cumul sur 12 mois ;
- `DE_1` (`indicateur/stat-demandeurs`, nomenclature `CATCAND`) : demandeurs
  d'emploi inscrits en fin de trimestre, catégorie A et catégories A, B, C.

Le backend en tire le nombre de demandeurs par offre, à côté de nos propres
offres. Une ligne par couple dans `ft_market_quarterly` :

    {_id: "75|M1805", departementCode, departementName, romeCode, status, sourceVersion,
     fetchedAt, latestPeriod, latest: {période la plus récente}, series: [
       {period: "2026T2", offersFt, offersAll, offersFt12m, offersAll12m,
        jobseekersA, jobseekersAbc}, …]}

**Contraintes de l'API**, relevées en décembre 2026 :

- un appel = un territoire × un métier × un indicateur, sans filtre de
  période : chaque réponse rend tout l'historique (depuis 2021T1) ;
- réponse vide = 200 sans `listeValeursParPeriode` ; code ROME inconnu = 404 ;
- effectifs **arrondis à la dizaine** (les petits couples tombent à 0) ;
- 10 appels/s par application ; ~62 000 couples × 2 indicateurs.

**Par lots, et seulement quand France Travail publie.** Chaque nuit, un
appel témoin (`PROBE_*`) lit la date de mise à jour de la publication
(`datMaj` de premier niveau). Un couple est à relire s'il n'a jamais été lu
ou s'il l'a été pour une publication antérieure ; on en lit au plus
`COUPLES_PER_RUN`. Après une publication trimestrielle, tout le stock est
relu en quelques nuits ; le reste du temps, la tâche ne fait qu'un appel.
"""
import logging
import sys
from datetime import datetime

import requests
from pymongo import ASCENDING, UpdateOne
from pymongo.database import Database

from src.aggregate.market_stats import COLLECTION as DAILY_STATS, LEVEL_ROME_DEPARTEMENT, UNKNOWN
from src.clock import naive_utc_now
from src.france_travail.errors import ApiUnavailableError
from src.refine.regions import DEPARTEMENT_NAMES

log = logging.getLogger(__name__)

COLLECTION = "ft_market_quarterly"

OFFERS_PATH = "/indicateur/stat-offres"
OFFERS_NOMENCLATURE = "ORIGINEOFF"
JOBSEEKERS_PATH = "/indicateur/stat-demandeurs"
JOBSEEKERS_NOMENCLATURE = "CATCAND"
TERRITORY_TYPE = "DEP"
ACTIVITY_TYPE = "ROME"
PERIOD_TYPE = "TRIMESTRE"

# Valeurs gardées, par code de nomenclature de l'API -> champ de `series`.
OFFERS_FIELDS = {
    "PE": "offersFt",
    "TOFF": "offersAll",
    "PE-CUMUL12MOIS": "offersFt12m",
    "TOFF-CUMUL12MOIS": "offersAll12m",
}
JOBSEEKERS_FIELDS = {"A": "jobseekersA", "ABC": "jobseekersAbc"}
SERIES_FIELDS = (*OFFERS_FIELDS.values(), *JOBSEEKERS_FIELDS.values())

# Couple témoin pour lire la date de publication : Paris × développeur
# informatique, toujours renseigné. N'importe quel couple non vide ferait l'affaire.
PROBE_DEPARTEMENT = "75"
PROBE_ROME = "M1805"

# Couples relus par nuit : 2 appels chacun à 8 appels/s (débit du client),
# 12 000 couples font 24 000 appels, soit environ 50 minutes. Les ~62 000
# couples d'une publication sont relus en 6 nuits.
COUPLES_PER_RUN = 12_000

STATUS_PENDING = "pending"
STATUS_OK = "ok"
STATUS_EMPTY = "empty"  # l'API ne publie rien pour ce couple (200 sans valeurs)
STATUS_UNKNOWN_CODE = "unknown_code"  # 404 : code ROME absent de la nomenclature de l'API


class MissingPublicationDateError(Exception):
    """L'appel témoin ne rend pas de date de publication : on ne sait pas quoi relire."""


def request_body(departement: str, rome: str, nomenclature: str) -> dict:
    """Corps d'un appel d'indicateur ; `codeTypeNomenclature` est obligatoire (400 sinon).

    Même forme pour l'API « Accès à l'emploi » (collect/job_access.py), qui
    partage le catalogue d'indicateurs de Marché du travail.
    """
    return {
        "codeTypeTerritoire": TERRITORY_TYPE,
        "codeTerritoire": departement,
        "codeTypeActivite": ACTIVITY_TYPE,
        "codeActivite": rome,
        "codeTypePeriode": PERIOD_TYPE,
        "codeTypeNomenclature": nomenclature,
    }


def publication_version(response) -> str | None:
    """Date de mise à jour de la publication (`datMaj` de premier niveau), telle quelle."""
    value = response.get("datMaj") if isinstance(response, dict) else None
    return value if isinstance(value, str) and value else None


def quarterly_values(response, fields: dict[str, str]) -> dict[str, dict[str, int]]:
    """Fonction pure : `{période: {champ: valeur}}` des nomenclatures gardées, trimestres seulement."""
    values: dict[str, dict[str, int]] = {}
    entries = response.get("listeValeursParPeriode") if isinstance(response, dict) else None
    for entry in entries if isinstance(entries, list) else []:
        if not isinstance(entry, dict) or entry.get("codeTypePeriode") != PERIOD_TYPE:
            continue
        field = fields.get(entry.get("codeNomenclature"))
        period = entry.get("codePeriode")
        value = entry.get("valeurPrincipaleNombre")
        if field is None or not isinstance(period, str) or not isinstance(value, (int, float)):
            continue
        values.setdefault(period, {})[field] = int(value)
    return values


def build_series(offers_response, jobseekers_response) -> list[dict]:
    """Fonction pure : une ligne par trimestre (le plus ancien d'abord), `None` là où l'API ne dit rien."""
    offers = quarterly_values(offers_response, OFFERS_FIELDS)
    jobseekers = quarterly_values(jobseekers_response, JOBSEEKERS_FIELDS)
    periods = sorted(set(offers) | set(jobseekers), key=period_key)
    return [
        {"period": period, **{field: (offers.get(period, {}) | jobseekers.get(period, {})).get(field) for field in SERIES_FIELDS}}
        for period in periods
    ]


def period_key(period: str) -> tuple[int, int]:
    """`2026T2` -> (2026, 2), pour trier ; une période illisible passe en tête."""
    year, _, quarter = period.partition("T")
    return (int(year), int(quarter)) if year.isdigit() and quarter.isdigit() else (0, 0)


def sync_couples(db: Database, collection: str = COLLECTION) -> int:
    """Ajoute à `collection` les couples métier × département vus dans `market_stats_daily` (sans toucher aux existants)."""
    pipeline = [
        {"$match": {"level": LEVEL_ROME_DEPARTEMENT, "romeCode": {"$ne": UNKNOWN}, "departementCode": {"$ne": UNKNOWN}}},
        {"$group": {"_id": {"rome": "$romeCode", "departement": "$departementCode"}}},
    ]
    writes = [
        UpdateOne(
            {"_id": couple_id(row["_id"]["departement"], row["_id"]["rome"])},
            {"$setOnInsert": {
                "departementCode": row["_id"]["departement"],
                "departementName": DEPARTEMENT_NAMES.get(row["_id"]["departement"]),
                "romeCode": row["_id"]["rome"],
                "status": STATUS_PENDING,
            }},
            upsert=True,
        )
        for row in db[DAILY_STATS].aggregate(pipeline)
        if isinstance(row["_id"].get("rome"), str) and isinstance(row["_id"].get("departement"), str)
    ]
    if not writes:
        return 0
    return db[collection].bulk_write(writes, ordered=False).upserted_count


def couple_id(departement: str, rome: str) -> str:
    return f"{departement}|{rome}"


def couples_to_fetch(db: Database, version: str, limit: int, collection: str = COLLECTION) -> list[dict]:
    """Couples jamais lus ou lus pour une publication antérieure, les plus anciens d'abord."""
    if limit <= 0:
        return []  # `limit(0)` voudrait dire « sans limite » pour MongoDB
    cursor = (
        db[collection]
        .find({"sourceVersion": {"$ne": version}}, {"departementCode": 1, "romeCode": 1})
        .sort([("fetchedAt", ASCENDING), ("_id", ASCENDING)])
        .limit(limit)
    )
    return list(cursor)


def fetch_couple(client, departement: str, rome: str) -> tuple[str, list[dict]]:
    """Statut et série d'un couple ; lève `ApiUnavailableError` si l'API ne répond pas."""
    try:
        offers = client.post_json(OFFERS_PATH, request_body(departement, rome, OFFERS_NOMENCLATURE))
        jobseekers = client.post_json(JOBSEEKERS_PATH, request_body(departement, rome, JOBSEEKERS_NOMENCLATURE))
    except requests.HTTPError as error:
        if error.response is not None and error.response.status_code == 404:
            return STATUS_UNKNOWN_CODE, []
        raise
    series = build_series(offers, jobseekers)
    return (STATUS_OK if series else STATUS_EMPTY), series


def store_couple(db: Database, couple: dict, status: str, series: list[dict], version: str, now: datetime) -> None:
    latest = series[-1] if series else None
    db[COLLECTION].update_one(
        {"_id": couple["_id"]},
        {"$set": {
            "status": status,
            "series": series,
            "latestPeriod": latest["period"] if latest else None,
            "latest": latest,
            "sourceVersion": version,
            "fetchedAt": now,
        }},
    )


def refresh_market_stats(db: Database, client, now: datetime, couples_per_run: int = COUPLES_PER_RUN) -> dict:
    """Appel témoin, ajout des nouveaux couples, puis un lot de couples à relire."""
    probe = client.post_json(OFFERS_PATH, request_body(PROBE_DEPARTEMENT, PROBE_ROME, OFFERS_NOMENCLATURE))
    version = publication_version(probe)
    if version is None:
        raise MissingPublicationDateError("l'appel témoin ne rend pas de datMaj")
    added = sync_couples(db)
    counts = {STATUS_OK: 0, STATUS_EMPTY: 0, STATUS_UNKNOWN_CODE: 0, "failed": 0}
    for couple in couples_to_fetch(db, version, couples_per_run):
        try:
            status, series = fetch_couple(client, couple["departementCode"], couple["romeCode"])
        except (ApiUnavailableError, requests.HTTPError) as error:
            log.warning("couple %s non relu : %s", couple["_id"], error)
            counts["failed"] += 1
            continue
        store_couple(db, couple, status, series, version, now)
        counts[status] += 1
    remaining = db[COLLECTION].count_documents({"sourceVersion": {"$ne": version}})
    return {"version": version, "added": added, **counts, "remaining": remaining}


def ensure_indexes(db: Database) -> None:
    """Lectures du backend : un métier sur tous les départements, un département sur tous les métiers."""
    db[COLLECTION].create_index([("romeCode", ASCENDING)])
    db[COLLECTION].create_index([("departementCode", ASCENDING)])
    db[COLLECTION].create_index([("sourceVersion", ASCENDING), ("fetchedAt", ASCENDING)])


def main() -> int:
    from src.config import france_travail_credentials
    from src.database import open_database
    from src.france_travail.client import build_market_client

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    client = build_market_client(france_travail_credentials())
    with open_database() as db:
        ensure_indexes(db)
        try:
            summary = refresh_market_stats(db, client, naive_utc_now())
        except MissingPublicationDateError as error:
            log.error("Marché du travail non mis à jour : %s", error)
            return 1
    log.info(
        "Marché du travail (publication %s) : %d couples ajoutés, %d relus, %d vides, %d codes inconnus, "
        "%d en échec, %d restant à relire",
        summary["version"],
        summary["added"],
        summary[STATUS_OK],
        summary[STATUS_EMPTY],
        summary[STATUS_UNKNOWN_CODE],
        summary["failed"],
        summary["remaining"],
    )
    # Un lot entièrement en échec signale une panne de l'API, pas un couple isolé.
    read = summary[STATUS_OK] + summary[STATUS_EMPTY] + summary[STATUS_UNKNOWN_CODE]
    return 1 if summary["failed"] and not read else 0


if __name__ == "__main__":
    sys.exit(main())
