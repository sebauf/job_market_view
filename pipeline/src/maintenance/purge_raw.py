"""Purge des versions brutes anciennes de `offers_raw`.

    python -m src.maintenance.purge_raw

Seule suppression de données du pipeline. Le brut sert à recalculer le
raffinage après un changement de règle ; au-delà de `RAW_RETENTION_DAYS`, la
dernière version de chaque offre reste dans `offers`.
"""
import logging
import sys
from datetime import datetime, timedelta

from pymongo.database import Database

from src.clock import naive_utc_now

log = logging.getLogger(__name__)

# 14 jours. `offers_raw` ne sert qu'à recalculer la normalisation après un
# changement de règle, ce qui se fait dans les jours qui suivent : deux
# semaines suffisent. Le disque MongoDB est partagé avec item_scrapper ; passer
# de 30 à 14 jours ramène le plafond du brut d'environ 2 Go à environ 1 Go non
# compressé (mesure de la base de production, 2026-12-10).
RAW_RETENTION_DAYS = 14


def purge_raw(db: Database, now: datetime) -> int:
    """Supprime les versions brutes lues il y a plus de `RAW_RETENTION_DAYS` jours."""
    cutoff = now - timedelta(days=RAW_RETENTION_DAYS)
    return db.offers_raw.delete_many({"fetchedAt": {"$lt": cutoff}}).deleted_count


def main() -> int:
    from src.database import open_database

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    with open_database() as db:
        deleted = purge_raw(db, naive_utc_now())
    log.info("%d versions brutes supprimées", deleted)
    return 0


if __name__ == "__main__":
    sys.exit(main())
