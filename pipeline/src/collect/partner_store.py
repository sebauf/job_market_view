"""Écriture des offres des autres sources (Adzuna, Choisir le service public) et leur fermeture.

Chaque source traduit ses annonces au format des offres France Travail
(`PartnerOffer.payload`) : la normalisation, la recherche et l'écran d'une
offre les lisent alors comme les autres. La version d'origine, telle que la
source l'a donnée, est gardée dans `offers_raw` (purgée après 14 jours comme
celles de France Travail).

Différences avec France Travail (collect/store) :

- `_id` porte le préfixe de la source (`adzuna-…`, `csp-…`) : jamais de
  collision avec un identifiant France Travail ;
- aucune de ces sources n'est relue en entier chaque jour : une offre ne se
  ferme pas parce qu'un balayage ne l'a pas vue, mais à sa date
  d'expiration `expiresAt` (fin de publication annoncée, ou durée de vie
  supposée), cf. `close_expired_partner_offers` ;
- le statut n'est posé qu'à la création : une offre marquée `duplicate`
  (refine/deduplicate) le reste quand la source la renvoie.
"""
from dataclasses import dataclass
from datetime import datetime

from pymongo import UpdateOne
from pymongo.database import Database

from src.collect.store import CLOSED, DUPLICATE, OPEN, without_personal_fields
from src.sources import PARTNERS_ONLY


# Format des dates de l'API France Travail (`dateCreation`) : le backend trie
# et compare ces chaînes telles quelles, toutes les sources doivent l'imiter.
API_DATE_FORMAT = "%Y-%m-%dT%H:%M:%S.000Z"


def api_date(moment: datetime) -> str:
    """Date au format de `dateCreation` de France Travail, en UTC."""
    return moment.strftime(API_DATE_FORMAT)


@dataclass(frozen=True)
class PartnerOffer:
    """Une annonce d'une autre source, traduite au format France Travail."""

    source: str
    # Identifiant préfixé par la source, aussi `payload["id"]`.
    offer_id: str
    payload: dict
    # L'annonce telle que la source l'a donnée (gardée dans `offers_raw`).
    raw: dict
    expires_at: datetime


def save_partner_offers(db: Database, offers: list[PartnerOffer], seen_at: datetime) -> None:
    """Écrit un lot d'annonces ; idempotent (une annonce relue ne crée pas de doublon)."""
    if not offers:
        return
    db.offers_raw.bulk_write([_raw_upsert(offer, seen_at) for offer in offers], ordered=False)
    db.offers.bulk_write([_offer_upsert(offer, seen_at) for offer in offers], ordered=False)


def known_offer_ids(db: Database, offer_ids: list[str]) -> set[str]:
    """Ceux de `offer_ids` déjà présents dans `offers`."""
    return {doc["_id"] for doc in db.offers.find({"_id": {"$in": offer_ids}}, {"_id": 1})}


def close_expired_partner_offers(db: Database, now: datetime) -> int:
    """Ferme les offres des autres sources dont la date d'expiration est passée ; renvoie leur nombre."""
    result = db.offers.update_many(
        {**PARTNERS_ONLY, "status": {"$in": [OPEN, DUPLICATE]}, "expiresAt": {"$lte": now}},
        {"$set": {"status": CLOSED, "closedAt": now}},
    )
    return result.modified_count


def reopen_extended_partner_offers(db: Database, now: datetime) -> int:
    """Rouvre une offre fermée dont la source a repoussé la fin de publication ; renvoie leur nombre."""
    result = db.offers.update_many(
        {**PARTNERS_ONLY, "status": CLOSED, "expiresAt": {"$gt": now}},
        {"$set": {"status": OPEN, "closedAt": None}},
    )
    return result.modified_count


def _raw_upsert(offer: PartnerOffer, seen_at: datetime) -> UpdateOne:
    updated = offer.payload.get("dateActualisation", "")
    return UpdateOne(
        {"_id": f"{offer.offer_id}@{updated}"},
        {
            "$setOnInsert": {
                "offerId": offer.offer_id,
                "source": offer.source,
                "dateActualisation": updated,
                "fetchedAt": seen_at,
                "payload": without_personal_fields(offer.raw),
            }
        },
        upsert=True,
    )


def _offer_upsert(offer: PartnerOffer, seen_at: datetime) -> UpdateOne:
    return UpdateOne(
        {"_id": offer.offer_id},
        {
            "$set": {
                "payload": offer.payload,
                "source": offer.source,
                "lastSeenAt": seen_at,
                "expiresAt": offer.expires_at,
            },
            "$setOnInsert": {"firstSeenAt": seen_at, "status": OPEN, "closedAt": None},
        },
        upsert=True,
    )
