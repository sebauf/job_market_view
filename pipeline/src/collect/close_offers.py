"""Fermeture des offres disparues de l'API.

L'API ne dit pas qu'une offre est pourvue : elle cesse simplement de la
montrer. Une offre ouverte absente des `CLOSE_AFTER_MISSED_SCANS` derniers
balayages **complets** est considérée fermée.

- Seuls les balayages complets comptent : un balayage dont une tranche a
  échoué n'a pas vu toutes les offres, et ses absences ne prouvent rien.
- Deux balayages plutôt qu'un : une offre momentanément invisible (mise à jour
  en cours côté France Travail) n'est pas fermée à tort. Avec un balayage par
  jour, une fermeture est datée au plus tard deux jours après la disparition ;
  la durée de vie d'une offre se calcule sur `lastSeenAt`, pas sur `closedAt`.
"""
from datetime import datetime

from pymongo.database import Database

from src.collect.store import CLOSED, OPEN
from src.sources import FRANCE_TRAVAIL_ONLY

# Voyage avec la fréquence du balayage (DAG quotidien) : 2 balayages = 2 jours.
CLOSE_AFTER_MISSED_SCANS = 2
FULL_SCAN = "full_scan"


def close_missing_offers(db: Database, now: datetime) -> int:
    """Ferme les offres absentes des derniers balayages complets ; renvoie leur nombre."""
    recent = list(
        db.ingestion_runs.find({"kind": FULL_SCAN, "complete": True}, {"startedAt": 1})
        .sort("startedAt", -1)
        .limit(CLOSE_AFTER_MISSED_SCANS)
    )
    if len(recent) < CLOSE_AFTER_MISSED_SCANS:
        return 0
    # Vue au plus tard avant le plus ancien de ces balayages = absente de tous.
    oldest_start = recent[-1]["startedAt"]
    result = db.offers.update_many(
        # Les autres sources ne passent pas par ce balayage : elles se ferment
        # à leur date d'expiration (collect/partner_store).
        {"status": OPEN, "lastSeenAt": {"$lt": oldest_start}, **FRANCE_TRAVAIL_ONLY},
        {"$set": {"status": CLOSED, "closedAt": now}},
    )
    return result.modified_count
