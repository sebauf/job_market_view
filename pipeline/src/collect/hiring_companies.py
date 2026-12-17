"""Entreprises susceptibles de recruter, par métier et département (La Bonne Boite).

    python -m src.collect.hiring_companies

Le « marché caché » : beaucoup d'entreprises embauchent sans publier d'offre.
L'API La Bonne Boite v2 (francetravail.io) compte, pour un métier ROME et un
lieu, les entreprises à fort potentiel d'embauche dans les 6 prochains mois
(`GET /nombreEntreprise`, réponse `{"hits": n, …}`). On met ce nombre à côté
du nombre d'employeurs distincts qui publient aujourd'hui une offre chez nous
pour le même couple. Une ligne par couple dans `hiring_companies` :

    {_id: "75|M1805", departementCode, departementName, romeCode,
     openOffers, publishers, publishersAt,           # nos offres, à chaque passage
     status, companies, fetchedAt}                   # La Bonne Boite, une fois par mois

**Les deux nombres ne s'emboîtent pas** : nos offres ne portent pas de SIRET,
donc on ne sait pas lesquelles des entreprises de La Bonne Boite publient.
`publishers` compte les clés d'entreprise distinctes (`normalized.company.key`,
cf. refine/company.py) des offres ouvertes, intermédiaires exclus (intérim,
placement : ils ne sont pas l'employeur) ; une offre sans nom d'entreprise
n'y compte pas.

**Contraintes de l'API**, d'après sa spécification OpenAPI (2.27.3) :

- département passé par numéro (`department_number`, entier) ; la Corse
  (2A, 2B) n'a pas de numéro entier et passe par son nom (`department`,
  noms de geo.api.gouv.fr, ceux de `DEPARTEMENT_NAMES`) ;
- 2 appels/s pour l'abonnement de l'application : les ~62 000 couples
  demanderaient près de 11 heures. On se limite aux couples qui ont au moins
  `MIN_OPEN_OFFERS` offres ouvertes à la dernière photographie, relus tous
  les `REFRESH_DAYS` jours, au plus `COUPLES_PER_RUN` par nuit.

**Non vérifié sur l'API réelle** : la forme de la réponse vient de la
spécification ; à contrôler au premier passage (journal de la tâche).
"""
import logging
import sys
from collections.abc import Iterable
from datetime import datetime, timedelta

import requests
from pymongo import ASCENDING, DESCENDING, UpdateOne
from pymongo.database import Database

from src.aggregate.market_stats import COLLECTION as DAILY_STATS, LEVEL_ROME_DEPARTEMENT, UNKNOWN
from src.clock import naive_utc_now
from src.collect.store import OPEN
from src.france_travail.errors import ApiUnavailableError
from src.refine.regions import DEPARTEMENT_NAMES
from src.sources import FRANCE_TRAVAIL_ONLY

log = logging.getLogger(__name__)

COLLECTION = "hiring_companies"
COUNT_PATH = "/nombreEntreprise"

# Offres ouvertes à la dernière photographie sous lesquelles un couple n'est
# pas interrogé : 30, le seuil de publication des médianes du backend
# (`MIN_SALARY_SAMPLE`) ; c'est aussi la règle proposée dans le document des
# rapports, pour tenir dans le débit de 2 appels/s.
MIN_OPEN_OFFERS = 30
# Fraîcheur d'un compte La Bonne Boite, en jours : l'API annonce un potentiel
# d'embauche « dans les 6 mois » ; un relevé mensuel suffit à le suivre.
REFRESH_DAYS = 30
# Couples interrogés par nuit : 1 appel chacun à 1,6 appel/s (débit du client),
# 3 000 couples font environ 31 minutes, soit 90 000 couples par mois au plus.
COUPLES_PER_RUN = 3_000

STATUS_PENDING = "pending"
STATUS_OK = "ok"
STATUS_REJECTED = "rejected"  # 400 ou 422 : métier ou lieu refusé par l'API

# Départements sans numéro entier (paramètre `department_number` de l'API).
DEPARTEMENTS_BY_NAME = frozenset({"2A", "2B"})
REJECTED_STATUSES = frozenset({400, 422})


def request_params(departement: str, rome: str) -> dict[str, str]:
    """Fonction pure : paramètres de `/nombreEntreprise` pour un couple."""
    if departement in DEPARTEMENTS_BY_NAME:
        return {"rome": rome, "department": DEPARTEMENT_NAMES[departement]}
    return {"rome": rome, "department_number": str(int(departement))}


def companies_count(response) -> int | None:
    """Fonction pure : `hits` de la réponse, `None` s'il manque ou n'est pas un entier."""
    hits = response.get("hits") if isinstance(response, dict) else None
    return hits if isinstance(hits, int) and not isinstance(hits, bool) and hits >= 0 else None


def publisher_counts(offers: Iterable[dict]) -> dict[tuple[str, str], int]:
    """Fonction pure : employeurs distincts par (département, ROME) parmi des offres ouvertes projetées."""
    keys: dict[tuple[str, str], set[str]] = {}
    for offer in offers:
        normalized = offer.get("normalized") or {}
        company = normalized.get("company") or {}
        rome = (offer.get("payload") or {}).get("romeCode")
        departement = (normalized.get("location") or {}).get("departementCode")
        key = company.get("key")
        if not (rome and departement and key) or company.get("intermediary"):
            continue
        keys.setdefault((departement, rome), set()).add(key)
    return {couple: len(names) for couple, names in keys.items()}


def couple_id(departement: str, rome: str) -> str:
    return f"{departement}|{rome}"


def eligible_couples(db: Database) -> dict[tuple[str, str], int]:
    """Offres ouvertes des couples d'au moins `MIN_OPEN_OFFERS` offres à la dernière photographie."""
    latest = db[DAILY_STATS].find_one({"level": LEVEL_ROME_DEPARTEMENT}, {"date": 1}, sort=[("date", DESCENDING)])
    if latest is None:
        return {}
    rows = db[DAILY_STATS].find(
        {
            "date": latest["date"],
            "level": LEVEL_ROME_DEPARTEMENT,
            "openOffers": {"$gte": MIN_OPEN_OFFERS},
            "romeCode": {"$ne": UNKNOWN},
            "departementCode": {"$ne": UNKNOWN},
        },
        {"romeCode": 1, "departementCode": 1, "openOffers": 1},
    )
    return {(row["departementCode"], row["romeCode"]): row["openOffers"] for row in rows}


def sync_couples(db: Database, eligible: dict[tuple[str, str], int], publishers: dict[tuple[str, str], int], now: datetime) -> None:
    """Écrit nos chiffres du jour pour chaque couple retenu, sans toucher au compte La Bonne Boite."""
    writes = [
        UpdateOne(
            {"_id": couple_id(departement, rome)},
            {
                "$set": {
                    "openOffers": open_offers,
                    "publishers": publishers.get((departement, rome), 0),
                    "publishersAt": now,
                },
                "$setOnInsert": {
                    "departementCode": departement,
                    "departementName": DEPARTEMENT_NAMES.get(departement),
                    "romeCode": rome,
                    "status": STATUS_PENDING,
                    "companies": None,
                    "fetchedAt": None,
                },
            },
            upsert=True,
        )
        for (departement, rome), open_offers in eligible.items()
    ]
    if writes:
        db[COLLECTION].bulk_write(writes, ordered=False)


def couples_to_fetch(db: Database, eligible: dict[tuple[str, str], int], now: datetime, limit: int) -> list[dict]:
    """Couples retenus jamais lus ou lus il y a plus de `REFRESH_DAYS` jours, les plus anciens d'abord."""
    if limit <= 0 or not eligible:
        return []  # `limit(0)` voudrait dire « sans limite » pour MongoDB
    cursor = (
        db[COLLECTION]
        .find(
            {
                "_id": {"$in": [couple_id(departement, rome) for departement, rome in eligible]},
                "$or": [{"fetchedAt": None}, {"fetchedAt": {"$lt": now - timedelta(days=REFRESH_DAYS)}}],
            },
            {"departementCode": 1, "romeCode": 1},
        )
        .sort([("fetchedAt", ASCENDING), ("_id", ASCENDING)])
        .limit(limit)
    )
    return list(cursor)


def fetch_couple(client, departement: str, rome: str) -> tuple[str, int | None]:
    """Statut et nombre d'entreprises d'un couple ; lève `ApiUnavailableError` si l'API ne répond pas."""
    try:
        response = client.get_json(COUNT_PATH, request_params(departement, rome))
    except requests.HTTPError as error:
        if error.response is not None and error.response.status_code in REJECTED_STATUSES:
            return STATUS_REJECTED, None
        raise
    count = companies_count(response)
    if count is None:
        raise ApiUnavailableError(f"{COUNT_PATH} : réponse sans nombre de résultats (hits)")
    return STATUS_OK, count


def refresh_hiring_companies(db: Database, client, now: datetime, couples_per_run: int = COUPLES_PER_RUN) -> dict:
    """Nos employeurs par couple, puis un lot de comptes La Bonne Boite à relire."""
    eligible = eligible_couples(db)
    open_offers = db.offers.find(
        {"status": OPEN, **FRANCE_TRAVAIL_ONLY},
        {"payload.romeCode": 1, "normalized.location.departementCode": 1, "normalized.company": 1},
    )
    sync_couples(db, eligible, publisher_counts(open_offers), now)
    counts = {STATUS_OK: 0, STATUS_REJECTED: 0, "failed": 0}
    for couple in couples_to_fetch(db, eligible, now, couples_per_run):
        try:
            status, companies = fetch_couple(client, couple["departementCode"], couple["romeCode"])
        except (ApiUnavailableError, requests.HTTPError) as error:
            log.warning("couple %s non lu : %s", couple["_id"], error)
            counts["failed"] += 1
            continue
        db[COLLECTION].update_one(
            {"_id": couple["_id"]}, {"$set": {"status": status, "companies": companies, "fetchedAt": now}}
        )
        counts[status] += 1
    remaining = len(couples_to_fetch(db, eligible, now, len(eligible)))
    return {"eligible": len(eligible), **counts, "remaining": remaining}


def ensure_indexes(db: Database) -> None:
    """Lectures du backend : un métier sur tous les départements."""
    db[COLLECTION].create_index([("romeCode", ASCENDING)])
    db[COLLECTION].create_index([("fetchedAt", ASCENDING)])


def main() -> int:
    from src.config import france_travail_credentials
    from src.database import open_database
    from src.france_travail.client import build_hiring_companies_client

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    client = build_hiring_companies_client(france_travail_credentials())
    with open_database() as db:
        ensure_indexes(db)
        summary = refresh_hiring_companies(db, client, naive_utc_now())
    log.info(
        "La Bonne Boite : %d couples retenus, %d lus, %d refusés, %d en échec, %d restant à lire",
        summary["eligible"],
        summary[STATUS_OK],
        summary[STATUS_REJECTED],
        summary["failed"],
        summary["remaining"],
    )
    # Un lot entièrement en échec signale une panne de l'API, pas un couple isolé.
    return 1 if summary["failed"] and not (summary[STATUS_OK] + summary[STATUS_REJECTED]) else 0


if __name__ == "__main__":
    sys.exit(main())
