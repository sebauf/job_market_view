"""Accès à l'emploi des demandeurs d'emploi, par métier recherché et département.

    python -m src.collect.job_access

Recopie depuis l'API « Accès à l'emploi des demandeurs d'emploi »
(francetravail.io) l'indicateur `ACC_1` (`POST /v1/indicateur/stat-acces-emploi`,
nomenclature `DUREEEMP`) : parmi les demandeurs d'emploi de catégorie A ou B
qui recherchent un métier, combien ont retrouvé un emploi dans les 6 mois, et
quelle part ils représentent, selon la durée de l'emploi retrouvé (`SUP1M` :
plus d'un mois ; emploi durable : plus de 6 mois ; toutes durées). Mêmes
couples métier × département que `ft_market_quarterly` (vus par notre
collecte), même relecture par publication. Une ligne par couple dans
`ft_job_access` :

    {_id: "75|M1805", departementCode, departementName, romeCode, status,
     sourceVersion, periodType, fetchedAt, latestPeriod, latest: {période la plus récente},
     series: [{period: "2025T4", durations: {"SUP1M": {label, count, rate, rateField}, …}}, …]}

**Écrit d'après la spécification OpenAPI (1.1), sans appel réel** : la session
qui avait exploré l'API recevait des 400 et des 500. Ce qui reste à confirmer
au premier passage, et que la tâche journalise :

- le type de période servi : la spécification cite `TRIMESTRE` et `ANNEE` ;
  l'appel témoin essaie les deux (`PERIOD_TYPES`) et garde le premier qui
  rend des valeurs ;
- le champ du taux : la valeur est de type `NB_ET_PCT` (« Nombre et % des
  retours à l'emploi AB ») ; le taux est lu dans `valeurPrincipaleTaux`, à
  défaut `valeurSecondairePourcentage` (`RATE_FIELDS`), et le champ retenu est
  gardé (`rateField`) ; il est en pourcentage (0 à 100), comme l'exemple de la
  spécification (49,3) ;
- le type de territoire : `DEP`, comme Marché du travail ; si l'API ne le sert
  pas, l'appel témoin échoue et la tâche sort en code 1 sans rien écrire.
"""
import logging
import sys
from datetime import datetime

import requests
from pymongo import ASCENDING
from pymongo.database import Database

from src.clock import naive_utc_now
from src.collect.ft_market_stats import (
    PROBE_DEPARTEMENT,
    PROBE_ROME,
    STATUS_EMPTY,
    STATUS_OK,
    STATUS_UNKNOWN_CODE,
    couples_to_fetch,
    period_key,
    publication_version,
    request_body,
    sync_couples,
)
from src.france_travail.errors import ApiUnavailableError

log = logging.getLogger(__name__)

COLLECTION = "ft_job_access"
ACCESS_PATH = "/v1/indicateur/stat-acces-emploi"
ACCESS_NOMENCLATURE = "DUREEEMP"
# Types de période essayés par l'appel témoin, dans cet ordre : le trimestre,
# comme Marché du travail, puis l'année (tous deux cités par la spécification).
PERIOD_TYPES = ("TRIMESTRE", "ANNEE")
# Champs où chercher le taux, dans cet ordre (cf. docstring).
RATE_FIELDS = ("valeurPrincipaleTaux", "valeurSecondairePourcentage")
COUNT_FIELD = "valeurPrincipaleNombre"

# Couples relus par nuit : 1 appel chacun à 8 appels/s (débit du client),
# 12 000 couples font environ 25 minutes ; les ~62 000 couples d'une
# publication sont relus en 6 nuits, comme Marché du travail.
COUPLES_PER_RUN = 12_000


class ProbeFailedError(Exception):
    """L'appel témoin ne rend de valeurs pour aucun type de période : rien n'est lu."""


def access_body(departement: str, rome: str, period_type: str) -> dict:
    """Corps d'un appel `ACC_1` : celui de Marché du travail, nomenclature et période propres."""
    return request_body(departement, rome, ACCESS_NOMENCLATURE) | {"codeTypePeriode": period_type}


def access_series(response, period_type: str) -> list[dict]:
    """Fonction pure : une ligne par période (la plus ancienne d'abord), un bloc par durée d'emploi."""
    by_period: dict[str, dict[str, dict]] = {}
    entries = response.get("listeValeursParPeriode") if isinstance(response, dict) else None
    for entry in entries if isinstance(entries, list) else []:
        if not isinstance(entry, dict) or entry.get("codeTypePeriode") != period_type:
            continue
        period = entry.get("codePeriode")
        code = entry.get("codeNomenclature")
        if not isinstance(period, str) or not isinstance(code, str):
            continue
        rate_field = next((field for field in RATE_FIELDS if _is_number(entry.get(field))), None)
        count = entry.get(COUNT_FIELD)
        if rate_field is None and not _is_number(count):
            continue
        by_period.setdefault(period, {})[code] = {
            "label": entry.get("libNomenclature") if isinstance(entry.get("libNomenclature"), str) else None,
            "count": int(count) if _is_number(count) else None,
            "rate": float(entry[rate_field]) if rate_field else None,
            "rateField": rate_field,
        }
    return [{"period": period, "durations": by_period[period]} for period in sorted(by_period, key=sort_key)]


def sort_key(period: str) -> tuple[int, int]:
    """`2025T4` comme Marché du travail ; une année seule (`2025`) passe en (2025, 0)."""
    return (int(period), 0) if period.isdigit() else period_key(period)


def probe(client) -> tuple[str, str]:
    """Version de publication et type de période servis, d'après le couple témoin ; lève `ProbeFailedError`."""
    problems = []
    for period_type in PERIOD_TYPES:
        try:
            response = client.post_json(ACCESS_PATH, access_body(PROBE_DEPARTEMENT, PROBE_ROME, period_type))
        except requests.HTTPError as error:
            status = error.response.status_code if error.response is not None else "?"
            problems.append(f"{period_type} : HTTP {status}")
            continue
        version = publication_version(response)
        if version is not None and access_series(response, period_type):
            return version, period_type
        problems.append(f"{period_type} : {'sans valeur' if version else 'sans datMaj'}")
    raise ProbeFailedError(" ; ".join(problems))


def fetch_couple(client, departement: str, rome: str, period_type: str) -> tuple[str, list[dict]]:
    """Statut et série d'un couple ; lève `ApiUnavailableError` si l'API ne répond pas."""
    try:
        response = client.post_json(ACCESS_PATH, access_body(departement, rome, period_type))
    except requests.HTTPError as error:
        if error.response is not None and error.response.status_code == 404:
            return STATUS_UNKNOWN_CODE, []
        raise
    series = access_series(response, period_type)
    return (STATUS_OK if series else STATUS_EMPTY), series


def refresh_job_access(db: Database, client, now: datetime, couples_per_run: int = COUPLES_PER_RUN) -> dict:
    """Appel témoin, ajout des nouveaux couples, puis un lot de couples à relire."""
    version, period_type = probe(client)
    source_version = f"{version}|{period_type}"
    added = sync_couples(db, COLLECTION)
    counts = {STATUS_OK: 0, STATUS_EMPTY: 0, STATUS_UNKNOWN_CODE: 0, "failed": 0}
    rate_fields: dict[str, int] = {}
    for couple in couples_to_fetch(db, source_version, couples_per_run, COLLECTION):
        try:
            status, series = fetch_couple(client, couple["departementCode"], couple["romeCode"], period_type)
        except (ApiUnavailableError, requests.HTTPError) as error:
            log.warning("couple %s non relu : %s", couple["_id"], error)
            counts["failed"] += 1
            continue
        for duration in (series[-1]["durations"].values() if series else []):
            rate_fields[str(duration["rateField"])] = rate_fields.get(str(duration["rateField"]), 0) + 1
        latest = series[-1] if series else None
        db[COLLECTION].update_one(
            {"_id": couple["_id"]},
            {"$set": {
                "status": status,
                "series": series,
                "latestPeriod": latest["period"] if latest else None,
                "latest": latest,
                "periodType": period_type,
                "sourceVersion": source_version,
                "fetchedAt": now,
            }},
        )
        counts[status] += 1
    remaining = db[COLLECTION].count_documents({"sourceVersion": {"$ne": source_version}})
    return {"version": version, "periodType": period_type, "added": added, **counts, "rateFields": rate_fields, "remaining": remaining}


def ensure_indexes(db: Database) -> None:
    """Lectures du backend : un métier sur tous les départements."""
    db[COLLECTION].create_index([("romeCode", ASCENDING)])
    db[COLLECTION].create_index([("sourceVersion", ASCENDING), ("fetchedAt", ASCENDING)])


def _is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def main() -> int:
    from src.config import france_travail_credentials
    from src.database import open_database
    from src.france_travail.client import build_job_access_client

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    client = build_job_access_client(france_travail_credentials())
    with open_database() as db:
        ensure_indexes(db)
        try:
            summary = refresh_job_access(db, client, naive_utc_now())
        except ProbeFailedError as error:
            log.error("Accès à l'emploi non mis à jour, appel témoin sans résultat : %s", error)
            return 1
    log.info(
        "Accès à l'emploi (publication %s, période %s) : %d couples ajoutés, %d relus, %d vides, "
        "%d codes inconnus, %d en échec, %d restant à relire ; champ du taux : %s",
        summary["version"],
        summary["periodType"],
        summary["added"],
        summary[STATUS_OK],
        summary[STATUS_EMPTY],
        summary[STATUS_UNKNOWN_CODE],
        summary["failed"],
        summary["remaining"],
        summary["rateFields"],
    )
    read = summary[STATUS_OK] + summary[STATUS_EMPTY] + summary[STATUS_UNKNOWN_CODE]
    return 1 if summary["failed"] and not read else 0


if __name__ == "__main__":
    sys.exit(main())
