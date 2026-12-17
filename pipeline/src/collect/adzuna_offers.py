"""Collecte quotidienne des nouvelles annonces Adzuna (France).

    python -m src.collect.adzuna_offers

Le quota gratuit d'Adzuna (quelques centaines d'appels par jour, 50
annonces par appel) ne permet pas de relire tout son stock chaque nuit,
comme on le fait pour France Travail. On lit donc les annonces **les plus
récentes d'abord** (`sort_by=date`) des `MAX_DAYS_OLD` derniers jours, page
après page, jusqu'à :

- une page dont aucune annonce n'est nouvelle : la collecte de la veille est
  rattrapée ;
- ou `MAX_CALLS_PER_RUN` appels.

Les annonces sont traduites au format France Travail (adzuna/translate) et
écrites par collect/partner_store. Elles se ferment à leur date
d'expiration supposée (refine/deduplicate).

Sans `ADZUNA_APP_ID` / `ADZUNA_APP_KEY`, la tâche ne fait rien et réussit :
le DAG tourne avant que la clé soit demandée. Code de sortie 1 si l'API
refuse la clé ou reste indisponible.
"""
import logging
import sys
import uuid
from datetime import datetime
from typing import Protocol

from pymongo.database import Database

from src.adzuna.client import AdzunaPage, AdzunaUnavailableError
from src.adzuna.translate import to_partner_offer
from src.clock import naive_utc_now
from src.collect.partner_store import known_offer_ids, save_partner_offers
from src.collect.store import ensure_collections, ensure_indexes

log = logging.getLogger(__name__)

ADZUNA_OFFERS = "adzuna_offers"
# Deux jours plutôt qu'un : une nuit manquée (panne, quota épuisé) se
# rattrape la suivante.
MAX_DAYS_OLD = 2
# 200 appels × 50 annonces = 10 000 annonces par nuit au plus, en 10 min à
# 20 appels/min. Sous le quota quotidien relevé sur les comptes gratuits
# (250), pour garder de la marge aux essais à la main. À relever si le
# compte obtient un quota plus large.
MAX_CALLS_PER_RUN = 200


class NewestAds(Protocol):
    calls: int

    def newest(self, page: int, max_days_old: int) -> AdzunaPage: ...


def collect_adzuna(db: Database, client: NewestAds, now: datetime, max_calls: int = MAX_CALLS_PER_RUN) -> dict:
    """Lit les annonces récentes jusqu'à retrouver celles déjà vues ; renvoie le résumé journalisé."""
    ensure_collections(db)
    ensure_indexes(db)
    run_id = f"{ADZUNA_OFFERS}-{now:%Y%m%dT%H%M%S}-{uuid.uuid4().hex[:6]}"
    db.ingestion_runs.insert_one({"_id": run_id, "kind": ADZUNA_OFFERS, "startedAt": now})
    summary = {"pages": 0, "read": 0, "new": 0, "skipped": 0, "available": None, "caughtUp": False}
    for page in range(1, max_calls + 1):
        result = client.newest(page, MAX_DAYS_OLD)
        summary["pages"] = page
        summary["available"] = result.count
        offers = [offer for offer in map(to_partner_offer, result.results) if offer is not None]
        summary["read"] += len(result.results)
        summary["skipped"] += len(result.results) - len(offers)
        if not offers:
            summary["caughtUp"] = not result.results
            break
        known = known_offer_ids(db, [offer.offer_id for offer in offers])
        save_partner_offers(db, offers, now)
        summary["new"] += len(offers) - len(known)
        if len(known) == len(offers):
            summary["caughtUp"] = True
            break
    db.ingestion_runs.update_one({"_id": run_id}, {"$set": summary | {"finishedAt": naive_utc_now()}})
    return summary | {"runId": run_id}


def main() -> int:
    from src.adzuna.client import build_adzuna_client
    from src.config import adzuna_credentials
    from src.database import open_database

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    credentials = adzuna_credentials()
    if credentials is None:
        log.info("Adzuna non configuré (ADZUNA_APP_ID / ADZUNA_APP_KEY absents) : rien à collecter")
        return 0
    client = build_adzuna_client(credentials)
    try:
        with open_database() as db:
            summary = collect_adzuna(db, client, naive_utc_now())
    except AdzunaUnavailableError as error:
        log.error("collecte Adzuna interrompue après %d appels : %s", client.calls, error)
        return 1
    log.info(
        "Adzuna %s : %d pages, %d annonces lues, %d nouvelles, %d illisibles, %s disponibles, rattrapé=%s",
        summary["runId"],
        summary["pages"],
        summary["read"],
        summary["new"],
        summary["skipped"],
        summary["available"],
        summary["caughtUp"],
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
