"""Référentiel ROME : grands domaines > domaines professionnels > métiers.

Les offres ne portent qu'un code ROME (`K2304`) et son libellé. La hiérarchie
se lit dans le code lui-même — la lettre est le grand domaine (`K`), les trois
premiers caractères le domaine professionnel (`K23`) — mais les **libellés**
des deux niveaux du dessus ne viennent que du référentiel. Ce module les
recopie depuis l'API ROME 4.0 Métiers dans la collection `rome_referential`,
que le backend lit pour construire le filtre par métier de l'app.

Un seul appel suffit : `GET /domaine-professionnel` avec
`champs=code,libelle,grandDomaine(code,libelle),metiers(code,libelle)` rend
les trois niveaux à la fois.

Une ligne par nœud de l'arbre, identifiée par son code :

    {_id: "K23", level: "domaine", code: "K23", label: "…", parentCode: "K", seenAt}

**Remplacement complet, mais prudent.** Les nœuds lus sont écrits, ceux que
l'API ne rend plus sont supprimés (un code ROME retiré ne doit plus être
proposé). Avant toute écriture, la réponse est vérifiée (`check_referential`) :
une réponse tronquée ou vide viderait sinon le filtre de l'app.
"""
import logging
import sys
from datetime import datetime

from pymongo import ReplaceOne
from pymongo.database import Database

from src.clock import naive_utc_now

log = logging.getLogger(__name__)

COLLECTION = "rome_referential"
DOMAINS_PATH = "/domaine-professionnel"
DOMAINS_FIELDS = "code,libelle,grandDomaine(code,libelle),metiers(code,libelle)"

LEVEL_GRAND_DOMAINE = "grand_domaine"
LEVEL_DOMAINE = "domaine"
LEVEL_METIER = "metier"

# Les 14 grands domaines du ROME, de A à N : ossature stable de la
# nomenclature (inchangée par la refonte ROME 4.0 de 2023). Une réponse à
# laquelle il en manque un est tronquée : on n'écrit rien.
EXPECTED_GRAND_DOMAINS = frozenset("ABCDEFGHIJKLMN")

_CODE_LENGTH = {LEVEL_GRAND_DOMAINE: 1, LEVEL_DOMAINE: 3, LEVEL_METIER: 5}


class IncompleteReferentialError(Exception):
    """La réponse de l'API ne ressemble pas au référentiel complet : rien n'est écrit."""


def build_nodes(domains: list[dict]) -> list[dict]:
    """Nœuds de l'arbre (sans date), à partir de la réponse de `/domaine-professionnel`.

    Un code mal formé, ou dont le préfixe ne correspond pas à son parent, est
    ignoré : le backend retrouve le parent d'une offre par préfixe du code, un
    nœud incohérent y serait introuvable.
    """
    nodes: dict[str, dict] = {}
    for domain in domains:
        domain_code = _valid_code(domain.get("code"), LEVEL_DOMAINE)
        if domain_code is None:
            continue
        grand = domain.get("grandDomaine") or {}
        grand_code = domain_code[0]
        if grand.get("code") == grand_code and grand.get("libelle"):
            nodes.setdefault(grand_code, _node(LEVEL_GRAND_DOMAINE, grand_code, grand["libelle"], None))
        nodes[domain_code] = _node(LEVEL_DOMAINE, domain_code, domain.get("libelle"), grand_code)
        for job in domain.get("metiers") or []:
            job_code = _valid_code(job.get("code"), LEVEL_METIER)
            if job_code is not None and job_code.startswith(domain_code):
                nodes[job_code] = _node(LEVEL_METIER, job_code, job.get("libelle"), domain_code)
    return sorted(nodes.values(), key=lambda node: node["code"])


def check_referential(nodes: list[dict]) -> None:
    """Lève `IncompleteReferentialError` si un grand domaine manque ou n'a aucun métier."""
    grand_codes = {node["code"] for node in nodes if node["level"] == LEVEL_GRAND_DOMAINE}
    missing = sorted(EXPECTED_GRAND_DOMAINS - grand_codes)
    if missing:
        raise IncompleteReferentialError(f"grands domaines absents de la réponse : {', '.join(missing)}")
    with_jobs = {node["code"][0] for node in nodes if node["level"] == LEVEL_METIER}
    empty = sorted(EXPECTED_GRAND_DOMAINS - with_jobs)
    if empty:
        raise IncompleteReferentialError(f"grands domaines sans aucun métier : {', '.join(empty)}")


def store_referential(db: Database, nodes: list[dict], seen_at: datetime) -> dict:
    """Écrit les nœuds lus, supprime ceux que l'API ne rend plus. Rejouable."""
    writes = [ReplaceOne({"_id": node["code"]}, {**node, "_id": node["code"], "seenAt": seen_at}, upsert=True) for node in nodes]
    db[COLLECTION].bulk_write(writes, ordered=False)
    removed = db[COLLECTION].delete_many({"seenAt": {"$lt": seen_at}}).deleted_count
    counts = {level: sum(1 for node in nodes if node["level"] == level) for level in _CODE_LENGTH}
    return {**counts, "removed": removed}


def refresh_referential(db: Database, client, now: datetime) -> dict:
    """Lit le référentiel, le vérifie, puis le recopie. Lève si la réponse est incomplète."""
    domains = client.get_json(DOMAINS_PATH, {"champs": DOMAINS_FIELDS}) or []
    nodes = build_nodes(domains)
    check_referential(nodes)
    return store_referential(db, nodes, now)


def _valid_code(raw, level: str) -> str | None:
    code = raw.strip().upper() if isinstance(raw, str) else ""
    length = _CODE_LENGTH[level]
    if len(code) != length or code[0] not in EXPECTED_GRAND_DOMAINS or not code[1:].isdigit():
        return None
    return code


def _node(level: str, code: str, label, parent_code: str | None) -> dict:
    text = label.strip() if isinstance(label, str) else ""
    return {"level": level, "code": code, "label": text or code, "parentCode": parent_code}


def main() -> int:
    from src.config import france_travail_credentials
    from src.database import open_database
    from src.france_travail.client import build_rome_client

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    client = build_rome_client(france_travail_credentials())
    with open_database() as db:
        try:
            summary = refresh_referential(db, client, naive_utc_now())
        except IncompleteReferentialError as error:
            log.error("référentiel ROME non mis à jour : %s", error)
            return 1
    log.info(
        "référentiel ROME : %d grands domaines, %d domaines, %d métiers ; %d nœuds retirés",
        summary[LEVEL_GRAND_DOMAINE],
        summary[LEVEL_DOMAINE],
        summary[LEVEL_METIER],
        summary["removed"],
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
