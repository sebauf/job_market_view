"""Écriture des offres lues : `offers_raw` (versions brutes) et `offers` (état courant).

- `offers_raw` garde une version par couple (offre, `dateActualisation`) : une
  offre relue sans changement n'ajoute rien. C'est la couche « brute », d'où
  l'on peut tout recalculer ; elle est purgée après `RAW_RETENTION_DAYS`
  (cf. maintenance/purge_raw).
- `offers` garde une ligne par offre : la dernière version lue, et les dates
  qui font l'historique (`firstSeenAt`, `lastSeenAt`, `closedAt`).

`seen_at` est l'heure de **début** du balayage, la même pour toutes les offres
qu'il lit : la fermeture des offres disparues compare `lastSeenAt` aux débuts
de balayage (cf. close_offers).
"""
from datetime import datetime

from pymongo import ASCENDING, UpdateOne
from pymongo.database import Database

# Champs retirés avant tout stockage. `contact` porte le nom, le téléphone ou
# l'e-mail d'un recruteur : donnée personnelle sans usage pour des statistiques.
PERSONAL_FIELDS = ("contact",)

OPEN = "open"
CLOSED = "closed"


def without_personal_fields(offer: dict) -> dict:
    return {key: value for key, value in offer.items() if key not in PERSONAL_FIELDS}


def raw_version_id(offer: dict) -> str:
    """Identifiant d'une version brute : l'offre et sa date d'actualisation."""
    return f"{offer['id']}@{offer.get('dateActualisation', '')}"


def save_offers(db: Database, offers: list[dict], scan_id: str, seen_at: datetime) -> None:
    """Écrit une page d'offres ; idempotent (une offre relue ne crée pas de doublon)."""
    cleaned = [without_personal_fields(offer) for offer in offers]
    db.offers_raw.bulk_write([_raw_upsert(offer, seen_at) for offer in cleaned], ordered=False)
    db.offers.bulk_write([_offer_upsert(offer, scan_id, seen_at) for offer in cleaned], ordered=False)


def _raw_upsert(offer: dict, seen_at: datetime) -> UpdateOne:
    return UpdateOne(
        {"_id": raw_version_id(offer)},
        {
            "$setOnInsert": {
                "offerId": offer["id"],
                "dateActualisation": offer.get("dateActualisation"),
                "fetchedAt": seen_at,
                "payload": offer,
            }
        },
        upsert=True,
    )


def _offer_upsert(offer: dict, scan_id: str, seen_at: datetime) -> UpdateOne:
    # Une offre fermée qui réapparaît (republication, panne de l'API mal
    # détectée) redevient ouverte : l'état suit ce que l'API montre.
    return UpdateOne(
        {"_id": offer["id"]},
        {
            "$set": {
                "payload": offer,
                "lastSeenAt": seen_at,
                "lastScanId": scan_id,
                "status": OPEN,
                "closedAt": None,
            },
            "$setOnInsert": {"firstSeenAt": seen_at},
        },
        upsert=True,
    )


def ensure_indexes(db: Database) -> None:
    """Index des requêtes du pipeline ; sans effet s'ils existent déjà."""
    db.offers.create_index([("status", ASCENDING), ("lastSeenAt", ASCENDING)])
    db.offers.create_index([("payload.romeCode", ASCENDING), ("payload.dateCreation", ASCENDING)])
    db.offers.create_index([("payload.lieuTravail.commune", ASCENDING)])
    db.offers_raw.create_index([("fetchedAt", ASCENDING)])
    db.offers_raw.create_index([("offerId", ASCENDING)])
    db.ingestion_runs.create_index([("kind", ASCENDING), ("complete", ASCENDING), ("startedAt", ASCENDING)])
