"""Balayage complet quotidien : toutes les offres en ligne, France entière, tous métiers.

    python -m src.collect.full_scan

1. compte les offres en ligne (total national, sans filtre) ;
2. parcourt le stock par tranches de dates de création (cf. slicing) et écrit
   chaque page dans `offers_raw` et `offers` ;
3. juge le balayage complet ou non (tranches en échec, tranches tronquées,
   couverture du total national) et l'enregistre dans `ingestion_runs` ;
4. s'il est complet, ferme les offres absentes des derniers balayages.

Code de sortie 1 si le balayage est incomplet : la tâche Airflow échoue,
ce qui se voit et déclenche sa reprise.
"""
import logging
import sys
import uuid
from dataclasses import dataclass
from typing import Protocol
from datetime import datetime, timedelta

from pymongo.database import Database

from src.clock import naive_utc_now
from src.collect.close_offers import FULL_SCAN, close_missing_offers
from src.collect.scan import OfferSearch, ScanProgress, scan_slices
from src.collect.slicing import root_slices
from src.collect.store import ensure_collections, ensure_indexes, save_offers

log = logging.getLogger(__name__)

# Ancienneté maximale des offres cherchées. Les offres restent en ligne
# quelques semaines à quelques mois ; deux ans laissent une marge large, et le
# contrôle de couverture signale s'il en manque (à revoir après les premiers
# balayages réels).
SCAN_LOOKBACK = timedelta(days=730)
ROOT_WINDOW = timedelta(days=30)
# Le stock bouge pendant le balayage (offres créées après le comptage, offres
# retirées avant d'être lues) : un écart de 2 % avec le total national est
# toléré. Estimation à confronter aux premiers balayages réels.
MIN_COVERAGE_RATIO = 0.98


class FullScanClient(OfferSearch, Protocol):
    def count(self, filters: dict[str, str]) -> int: ...
    def departements(self) -> list[str]: ...


@dataclass(frozen=True)
class ScanResult:
    scan_id: str
    expected_total: int
    distinct_offers: int
    progress: ScanProgress
    complete: bool
    closed_offers: int


def coverage_ratio(distinct_offers: int, expected_total: int) -> float:
    return 1.0 if expected_total == 0 else distinct_offers / expected_total


def is_complete(progress: ScanProgress, distinct_offers: int, expected_total: int) -> bool:
    """Un balayage complet est le seul qui autorise à fermer des offres."""
    return (
        not progress.failed_slices
        and not progress.truncated_slices
        and coverage_ratio(distinct_offers, expected_total) >= MIN_COVERAGE_RATIO
    )


def run_full_scan(db: Database, client: FullScanClient, now: datetime) -> ScanResult:
    scan_id = f"{FULL_SCAN}-{now:%Y%m%dT%H%M%S}-{uuid.uuid4().hex[:6]}"
    ensure_collections(db)  # avant ensure_indexes, qui créerait les collections en snappy
    ensure_indexes(db)
    db.ingestion_runs.insert_one({"_id": scan_id, "kind": FULL_SCAN, "startedAt": now, "complete": False})

    expected_total = client.count({})
    departements = client.departements()
    seen_ids: set[str] = set()

    def on_offers(offers: list[dict]) -> None:
        save_offers(db, offers, scan_id, now)
        seen_ids.update(offer["id"] for offer in offers)

    progress = scan_slices(client, root_slices(now, SCAN_LOOKBACK, ROOT_WINDOW), departements, on_offers)
    complete = is_complete(progress, len(seen_ids), expected_total)
    _record_run(db, scan_id, progress, expected_total, len(seen_ids), complete)
    # Fermer seulement après avoir enregistré ce balayage comme complet : il
    # compte parmi les derniers balayages complets que la fermeture consulte.
    closed = close_missing_offers(db, now) if complete else 0
    db.ingestion_runs.update_one({"_id": scan_id}, {"$set": {"closedOffers": closed, "finishedAt": naive_utc_now()}})
    return ScanResult(scan_id, expected_total, len(seen_ids), progress, complete, closed)


def _record_run(
    db: Database, scan_id: str, progress: ScanProgress, expected_total: int, distinct: int, complete: bool
) -> None:
    db.ingestion_runs.update_one(
        {"_id": scan_id},
        {
            "$set": {
                "complete": complete,
                "expectedTotal": expected_total,
                "distinctOffers": distinct,
                "coverageRatio": coverage_ratio(distinct, expected_total),
                "offersRead": progress.offers_read,
                "slicesFetched": progress.slices_fetched,
                "failedSlices": progress.failed_slices,
                "truncatedSlices": progress.truncated_slices,
            }
        },
    )


def main() -> int:
    from src.config import france_travail_credentials
    from src.database import open_database
    from src.france_travail.client import build_client

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    client = build_client(france_travail_credentials())
    with open_database() as db:
        result = run_full_scan(db, client, naive_utc_now())
    log.info(
        "balayage %s : %d offres distinctes sur %d annoncées (%.1f %%), %d tranches, "
        "%d en échec, %d tronquées, %d appels, %d offres fermées, complet=%s",
        result.scan_id,
        result.distinct_offers,
        result.expected_total,
        100 * coverage_ratio(result.distinct_offers, result.expected_total),
        result.progress.slices_fetched,
        len(result.progress.failed_slices),
        len(result.progress.truncated_slices),
        client.calls,
        result.closed_offers,
        result.complete,
    )
    return 0 if result.complete else 1


if __name__ == "__main__":
    sys.exit(main())
