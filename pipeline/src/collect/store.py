"""Écriture des offres lues : `offers_raw` (versions brutes) et `offers` (état courant).

- `offers_raw` garde une version par couple (offre, `dateActualisation`) : une
  offre relue sans changement n'ajoute rien. C'est la couche « brute », d'où
  l'on peut tout recalculer ; elle est purgée après `RAW_RETENTION_DAYS`, 14 jours
  (cf. maintenance/purge_raw).
- `offers` garde une ligne par offre : la dernière version lue, et les dates
  qui font l'historique (`firstSeenAt`, `lastSeenAt`, `closedAt`).

`seen_at` est l'heure de **début** du balayage, la même pour toutes les offres
qu'il lit : la fermeture des offres disparues compare `lastSeenAt` aux débuts
de balayage (cf. close_offers).

Les deux collections sont créées explicitement en compression zstd
(`ensure_collections`), avant toute écriture : le compresseur d'une collection
ne se choisit qu'à sa création, et une création implicite (upsert,
create_index) prendrait le défaut de WiredTiger, snappy.
"""
from datetime import datetime

from pymongo import ASCENDING, UpdateOne
from pymongo.database import Database
from pymongo.errors import CollectionInvalid, OperationFailure

from src.sources import FRANCE_TRAVAIL

# Compression des blocs de `offers` et `offers_raw`. Origine : mesure sur la
# base de production (2026-12-10, MongoDB 7.0) après recopie de snappy (défaut)
# vers zstd — `offers` 1 212 → 414 Mo, `offers_raw` 717 → 351 Mo, soit 2 à 3
# fois moins de disque, pour un coût CPU négligeable à ce débit d'écriture.
ZSTD_STORAGE_ENGINE = {"wiredTiger": {"configString": "block_compressor=zstd"}}
COMPRESSED_COLLECTIONS = ("offers", "offers_raw")

# Code Mongo renvoyé quand une autre connexion (le backend, au démarrage) a
# créé la collection entre notre vérification et notre création.
NAMESPACE_EXISTS = 48

# Champs retirés avant tout stockage. `contact` porte le nom, le téléphone ou
# l'e-mail d'un recruteur : donnée personnelle sans usage pour des statistiques.
PERSONAL_FIELDS = ("contact",)

OPEN = "open"
CLOSED = "closed"
# Offre d'une autre source que France Travail, déjà publiée par une autre
# offre ouverte (cf. refine/deduplicate) : gardée, mais hors de la liste.
DUPLICATE = "duplicate"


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
                "source": FRANCE_TRAVAIL,
                "lastSeenAt": seen_at,
                "lastScanId": scan_id,
                "status": OPEN,
                "closedAt": None,
            },
            "$setOnInsert": {"firstSeenAt": seen_at},
        },
        upsert=True,
    )


def ensure_collections(db: Database) -> None:
    """Crée `offers` et `offers_raw` en zstd si elles n'existent pas.

    Une collection existante est laissée telle quelle : ni recréée ni
    convertie (la conversion d'une base existante est une opération manuelle,
    cf. pipeline/README.md, « Compression zstd »).
    """
    existing = set(db.list_collection_names())
    for name in COMPRESSED_COLLECTIONS:
        if name in existing:
            continue
        try:
            db.create_collection(name, storageEngine=ZSTD_STORAGE_ENGINE)
        except CollectionInvalid:
            pass  # créée entre-temps, vue par le pilote
        except OperationFailure as error:
            if error.code != NAMESPACE_EXISTS:
                raise


def ensure_indexes(db: Database) -> None:
    """Index des requêtes du pipeline ; sans effet s'ils existent déjà."""
    db.offers.create_index([("status", ASCENDING), ("lastSeenAt", ASCENDING)])
    db.offers.create_index([("payload.romeCode", ASCENDING), ("payload.dateCreation", ASCENDING)])
    db.offers.create_index([("payload.lieuTravail.commune", ASCENDING)])
    # Fermeture et réouverture des offres des autres sources (collect/partner_store).
    db.offers.create_index([("source", ASCENDING), ("status", ASCENDING), ("expiresAt", ASCENDING)])
    db.offers_raw.create_index([("fetchedAt", ASCENDING)])
    db.offers_raw.create_index([("offerId", ASCENDING)])
    db.ingestion_runs.create_index([("kind", ASCENDING), ("complete", ASCENDING), ("startedAt", ASCENDING)])
