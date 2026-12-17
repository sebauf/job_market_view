"""Entretien des offres des autres sources : fermeture à expiration, puis dédoublonnage.

    python -m src.refine.deduplicate

1. ferme les offres Adzuna et Choisir le service public dont la date
   d'expiration est passée, rouvre celles dont la source a repoussé la fin
   de publication (collect/partner_store) ;
2. rapproche les offres publiées par plusieurs sources : celles qui
   partagent une clé `normalized.dedupKey` (refine/dedup_key).

## Laquelle garder

- **France Travail l'emporte** : son offre reste, et toute offre d'une
  autre source de même clé passe en `duplicate` ;
- entre autres sources seulement, la première vue (`firstSeenAt`, puis
  `_id`) reste ouverte, les suivantes passent en `duplicate` ;
- **une offre France Travail n'est jamais marquée** : ses éventuels doublons
  internes sont l'affaire de France Travail, et les statistiques comptent
  ses offres telles quelles.

`duplicate` sort l'offre de la liste de l'app (qui ne lit que `open`) sans
la supprimer. Le rapprochement est recalculé en entier à chaque passage :
une offre redevient `open` si celle qui la doublait est fermée.

Tourne après la normalisation, qui écrit `dedupKey`.
"""
import logging
import sys
import uuid
from collections.abc import Iterable
from datetime import datetime

from pymongo.database import Database

from src.clock import naive_utc_now
from src.collect.partner_store import close_expired_partner_offers, reopen_extended_partner_offers
from src.collect.store import DUPLICATE, OPEN
from src.sources import FRANCE_TRAVAIL

log = logging.getLogger(__name__)

DEDUPLICATE = "deduplicate"
# Taille des listes `$in` des mises à jour.
BATCH_SIZE = 1000


def is_france_travail(member: dict) -> bool:
    """Offre France Travail : `source` vaut `france_travail`, ou manque (offres d'avant les autres sources)."""
    return member.get("source") in (FRANCE_TRAVAIL, None)


def duplicate_ids(members: list[dict]) -> set[str]:
    """Offres d'un groupe de même clé à sortir de la liste ; fonction pure.

    `members` : `{"_id", "source", "firstSeenAt"}`. Jamais une offre France
    Travail ; toutes les autres s'il y en a une, sinon toutes sauf la
    première vue.
    """
    partners = [member for member in members if not is_france_travail(member)]
    if not partners:
        return set()
    if len(partners) < len(members):
        return {member["_id"] for member in partners}
    keeper = min(partners, key=lambda member: (member["firstSeenAt"], member["_id"]))
    return {member["_id"] for member in partners if member["_id"] != keeper["_id"]}


def shared_key_groups_pipeline() -> list[dict]:
    """Groupes d'offres visibles de même clé, d'au moins deux offres dont une d'une autre source."""
    return [
        {"$match": {"status": {"$in": [OPEN, DUPLICATE]}, "normalized.dedupKey": {"$type": "string"}}},
        # Membres réduits à ce que `duplicate_ids` lit : `$push` de `$$ROOT`
        # n'emporte alors pas le payload de chaque offre.
        {"$project": {"_id": 1, "source": 1, "firstSeenAt": 1, "key": "$normalized.dedupKey"}},
        {
            "$group": {
                "_id": "$key",
                "size": {"$sum": 1},
                "partners": {"$sum": {"$cond": [{"$eq": [{"$ifNull": ["$source", FRANCE_TRAVAIL]}, FRANCE_TRAVAIL]}, 0, 1]}},
                "members": {"$push": "$$ROOT"},
            }
        },
        {"$match": {"size": {"$gt": 1}, "partners": {"$gt": 0}}},
    ]


def deduplicate_offers(db: Database) -> dict:
    """Recalcule les statuts `duplicate` ; renvoie le nombre d'offres marquées et rendues."""
    expected: set[str] = set()
    for group in db.offers.aggregate(shared_key_groups_pipeline(), allowDiskUse=True):
        expected |= duplicate_ids(group["members"])
    current = {doc["_id"] for doc in db.offers.find({"status": DUPLICATE}, {"_id": 1})}
    marked = _set_status(db, expected - current, OPEN, DUPLICATE)
    restored = _set_status(db, current - expected, DUPLICATE, OPEN)
    return {"duplicates": len(expected), "marked": marked, "restored": restored}


def maintain_partner_offers(db: Database, now: datetime) -> dict:
    """Fermeture à expiration puis dédoublonnage, journalisés dans `ingestion_runs`."""
    run_id = f"{DEDUPLICATE}-{now:%Y%m%dT%H%M%S}-{uuid.uuid4().hex[:6]}"
    db.ingestion_runs.insert_one({"_id": run_id, "kind": DEDUPLICATE, "startedAt": now})
    summary = {
        "closed": close_expired_partner_offers(db, now),
        "reopened": reopen_extended_partner_offers(db, now),
        **deduplicate_offers(db),
    }
    db.ingestion_runs.update_one({"_id": run_id}, {"$set": summary | {"finishedAt": naive_utc_now()}})
    return summary | {"runId": run_id}


def _set_status(db: Database, ids: Iterable[str], from_status: str, to_status: str) -> int:
    changed = 0
    pending = sorted(ids)
    for start in range(0, len(pending), BATCH_SIZE):
        batch = pending[start : start + BATCH_SIZE]
        result = db.offers.update_many({"_id": {"$in": batch}, "status": from_status}, {"$set": {"status": to_status}})
        changed += result.modified_count
    return changed


def main() -> int:
    from src.database import open_database

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    with open_database() as db:
        summary = maintain_partner_offers(db, naive_utc_now())
    log.info(
        "entretien %s : %d offres expirées fermées, %d rouvertes ; %d doublons (%d marqués, %d rendus à la liste)",
        summary["runId"],
        summary["closed"],
        summary["reopened"],
        summary["duplicates"],
        summary["marked"],
        summary["restored"],
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
