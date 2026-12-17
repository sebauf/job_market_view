"""Import des offres en ligne de Choisir le service public (fichier hebdomadaire data.gouv.fr).

    python -m src.collect.public_service_offers

1. demande à l'API de data.gouv.fr les fichiers du jeu de données et retient
   le plus récent (`offres-datagouv-AAAAMMJJ.csv`, date dans le nom) ;
2. s'il a déjà été importé (même URL dans `ingestion_runs`), s'arrête : le
   fichier ne change qu'une fois par semaine ;
3. le lit en flux (~150 Mo, jamais en mémoire ni sur disque), ne garde que
   les offres encore en ligne (fin de publication à venir), traduites par
   public_service/translate, une seule par identifiant (la plus récente) ;
4. les écrit par lots (collect/partner_store).

Les offres dont la fin de publication passe sont fermées par
refine/deduplicate, chaque nuit, sans attendre le fichier suivant.

Limite : le fichier a jusqu'à une semaine de retard (parfois plus : le
dernier date du 22 novembre au 17 décembre 2026). Une offre publiée depuis
n'apparaît qu'au fichier suivant.
"""
import csv
import io
import logging
import re
import sys
import uuid
from collections.abc import Iterable, Iterator
from datetime import datetime

import requests
from pymongo.database import Database

from src.clock import naive_utc_now
from src.collect.partner_store import PartnerOffer, save_partner_offers
from src.collect.store import ensure_collections, ensure_indexes
from src.public_service.translate import to_partner_offer

log = logging.getLogger(__name__)

PUBLIC_SERVICE_OFFERS = "public_service_offers"
# Jeu de données « Les offres diffusées sur Choisir le Service Public » (DGAFP).
DATASET_API_URL = "https://www.data.gouv.fr/api/1/datasets/6322e99e12175f7eb26ff465/"
OFFERS_FILE = re.compile(r"^offres-datagouv-(\d{8})\.csv$")
CSV_DELIMITER = ";"
REQUEST_TIMEOUT_SECONDS = 120
BATCH_SIZE = 1000


def latest_offers_file(dataset: dict) -> tuple[str, str] | None:
    """(date du fichier AAAAMMJJ, URL) du fichier d'offres le plus récent ; `None` s'il n'y en a pas."""
    files = []
    for resource in dataset.get("resources") or []:
        match = OFFERS_FILE.match(str(resource.get("title") or ""))
        if match and isinstance(resource.get("url"), str):
            files.append((match.group(1), resource["url"]))
    return max(files) if files else None


def open_offers(rows: Iterable[dict], now: datetime) -> list[PartnerOffer]:
    """Offres encore en ligne à `now`, une par identifiant (la plus récemment publiée) ; fonction pure."""
    latest: dict[str, PartnerOffer] = {}
    for row in rows:
        offer = to_partner_offer(row)
        if offer is None or offer.expires_at <= now:
            continue
        kept = latest.get(offer.offer_id)
        if kept is None or offer.payload["dateActualisation"] >= kept.payload["dateActualisation"]:
            latest[offer.offer_id] = offer
    return list(latest.values())


def import_public_service_offers(db: Database, rows: Iterable[dict], file_date: str, url: str, now: datetime) -> dict:
    """Écrit les offres en ligne du fichier et journalise l'import ; renvoie le résumé."""
    ensure_collections(db)
    ensure_indexes(db)
    run_id = f"{PUBLIC_SERVICE_OFFERS}-{now:%Y%m%dT%H%M%S}-{uuid.uuid4().hex[:6]}"
    db.ingestion_runs.insert_one(
        {"_id": run_id, "kind": PUBLIC_SERVICE_OFFERS, "startedAt": now, "fileDate": file_date, "url": url}
    )
    offers = open_offers(rows, now)
    for start in range(0, len(offers), BATCH_SIZE):
        save_partner_offers(db, offers[start : start + BATCH_SIZE], now)
    summary = {"openOffers": len(offers), "complete": True}
    db.ingestion_runs.update_one({"_id": run_id}, {"$set": summary | {"finishedAt": naive_utc_now()}})
    return summary | {"runId": run_id}


def already_imported(db: Database, url: str) -> bool:
    return db.ingestion_runs.find_one({"kind": PUBLIC_SERVICE_OFFERS, "url": url, "complete": True}) is not None


def csv_rows(response: requests.Response) -> Iterator[dict]:
    """Lignes du CSV lues au fil du téléchargement (les champs peuvent contenir des retours à la ligne)."""
    response.raw.decode_content = True
    text = io.TextIOWrapper(response.raw, encoding="utf-8-sig", newline="")
    yield from csv.DictReader(text, delimiter=CSV_DELIMITER)


def main() -> int:
    from src.database import open_database

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    session = requests.Session()
    dataset = session.get(DATASET_API_URL, timeout=REQUEST_TIMEOUT_SECONDS)
    dataset.raise_for_status()
    latest = latest_offers_file(dataset.json())
    if latest is None:
        log.error("aucun fichier offres-datagouv-*.csv dans le jeu de données")
        return 1
    file_date, url = latest
    with open_database() as db:
        if already_imported(db, url):
            log.info("fichier du %s déjà importé : rien à faire", file_date)
            return 0
        with session.get(url, stream=True, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            response.raise_for_status()
            summary = import_public_service_offers(db, csv_rows(response), file_date, url, naive_utc_now())
    log.info("Choisir le service public %s : fichier du %s, %d offres en ligne", summary["runId"], file_date, summary["openOffers"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
