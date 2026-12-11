"""Fiches métiers ROME 4.0 : ce qu'est le métier, à côté de ce qu'en disent les offres.

    python -m src.collect.rome_job_sheets

Recopie depuis l'API ROME 4.0 Métiers (même scope que `rome_referential`) la
description de chaque métier dans la collection `rome_job_sheets`, que le
backend lit pour l'écran métier de l'app.

**Deux étapes, à cause de l'API.** La liste `GET /metier` rend les ~1 900
métiers en un appel, mais n'accepte qu'une partie des champs : les
compétences, contextes de travail, centres d'intérêt, thèmes et le drapeau
`obsolete` y sont refusés (400 « n'est pas selectionnable »), alors que
l'appel d'un seul métier `GET /metier/{code}` les rend. Et l'API est limitée
à 1 appel/s par application (en-têtes `X-Ratelimit-*-Clientidlimiter`) :
appeler les 1 900 fiches prend une demi-heure.

1. **Résumé, chaque nuit, en un appel** : libellé, définition, accès à
   l'emploi, appellations, emploi cadre ou réglementé, transitions. Les
   fiches que la liste ne rend plus sont supprimées.
2. **Détail, par lots** : au plus `DETAILS_PER_RUN` fiches par nuit, d'abord
   celles qui n'ont jamais été détaillées, puis les plus anciennes. Le stock
   entier est détaillé en une semaine environ, puis rafraîchi au même rythme.
   Une fiche en échec (404, API indisponible) est passée et retentée au lot
   suivant.

Les mobilités entre métiers ne sont pas sélectionnables (`mobilites` répond
400) ; l'API ROME 4.0 Fiches métiers (compétences groupées par enjeu,
savoirs) n'apporte rien que l'écran utilise.

Une ligne par code ROME :

    {_id: "M1805", code, label, definition, access, appellations: [str],
     executive, regulated, transitions: {ecological, digital, demographic}, seenAt,
     # après l'étape 2 :
     keySkills: [{kind, label}], workContexts: [{category, label}],
     interests: [str], themes: [str], obsolete, detailsSeenAt}
"""
import logging
import re
import sys
from datetime import datetime

import requests
from pymongo import ASCENDING, UpdateOne
from pymongo.database import Database

from src.clock import naive_utc_now
from src.france_travail.errors import ApiUnavailableError

log = logging.getLogger(__name__)

COLLECTION = "rome_job_sheets"
SHEETS_PATH = "/metier"
# Seuls champs que la liste accepte (vérifié sur l'API, décembre 2026).
SUMMARY_FIELDS = (
    "code,libelle,definition,accesEmploi,emploiCadre,emploiReglemente,"
    "transitionEcologique,transitionNumerique,transitionDemographique,appellations(libelle)"
)

# Le ROME 4.0 compte 1 923 fiches (liste de l'API, décembre 2026). Sous ce
# plancher, la réponse est tronquée : on n'écrit rien plutôt que de vider
# l'écran métier. Marge large : le référentiel évolue de quelques codes par an.
MIN_EXPECTED_SHEETS = 1500
# Fiches détaillées par nuit : 300 appels à 0,8 appel/s (débit du client ROME)
# font environ 6 minutes, et 1 923 fiches sont toutes détaillées en 7 nuits.
DETAILS_PER_RUN = 300

_CODE = re.compile(r"^[A-N]\d{4}$")
# L'API rend les sauts de ligne des textes longs sous la forme littérale `\n`
# (barre oblique inverse puis « n »), pas comme un vrai retour à la ligne.
_LITERAL_NEWLINE = re.compile(r"\s*\\n\s*")
_SPACES = re.compile(r"[ \t]{2,}")


class IncompleteSheetsError(Exception):
    """La liste rendue par l'API ne ressemble pas à la liste complète : rien n'est écrit."""


def clean_code(value) -> str | None:
    """Code ROME en majuscules (`M1805`), `None` s'il est mal formé."""
    code = value.strip().upper() if isinstance(value, str) else ""
    return code if _CODE.match(code) else None


def clean_text(value) -> str | None:
    """Texte de l'API avec de vrais sauts de ligne et sans espaces doublés ; `None` si vide."""
    if not isinstance(value, str):
        return None
    lines = [_SPACES.sub(" ", line).strip() for line in _LITERAL_NEWLINE.split(value)]
    text = "\n".join(line for line in lines if line)
    return text or None


def build_summary(raw: dict) -> dict | None:
    """Fonction pure : un élément de la liste `/metier` en résumé de fiche ; `None` si son code est invalide."""
    code = clean_code(raw.get("code"))
    if code is None:
        return None
    return {
        "code": code,
        "label": clean_text(raw.get("libelle")) or code,
        "definition": clean_text(raw.get("definition")),
        "access": clean_text(raw.get("accesEmploi")),
        "appellations": _labels(raw.get("appellations")),
        "executive": raw.get("emploiCadre") is True,
        "regulated": raw.get("emploiReglemente") is True,
        "transitions": {
            "ecological": raw.get("transitionEcologique") is True,
            "digital": raw.get("transitionNumerique") is True,
            "demographic": raw.get("transitionDemographique") is True,
        },
    }


def build_details(raw: dict) -> dict:
    """Fonction pure : la réponse de `/metier/{code}` réduite aux champs que la liste refuse."""
    return {
        "keySkills": [
            {"kind": item.get("type"), "label": label}
            for item in _items(raw.get("competencesMobiliseesPrincipales"))
            if (label := clean_text(item.get("libelle")))
        ],
        "workContexts": [
            {"category": item.get("categorie"), "label": label}
            for item in _items(raw.get("contextesTravail"))
            if (label := clean_text(item.get("libelle")))
        ],
        "interests": _labels(raw.get("centresInterets")),
        "themes": _labels(raw.get("themes")),
        "obsolete": raw.get("obsolete") is True,
    }


def build_summaries(response) -> list[dict]:
    """Résumés valides de la liste, un par code, triés par code."""
    summaries = {}
    for raw in response if isinstance(response, list) else []:
        summary = build_summary(raw) if isinstance(raw, dict) else None
        if summary is not None:
            summaries[summary["code"]] = summary
    return [summaries[code] for code in sorted(summaries)]


def check_summaries(summaries: list[dict]) -> None:
    """Lève `IncompleteSheetsError` si la liste compte trop peu de fiches."""
    if len(summaries) < MIN_EXPECTED_SHEETS:
        raise IncompleteSheetsError(f"{len(summaries)} fiches lues, {MIN_EXPECTED_SHEETS} au moins attendues")


def store_summaries(db: Database, summaries: list[dict], seen_at: datetime) -> dict:
    """Écrit les résumés (le détail déjà lu est gardé), supprime les fiches que la liste ne rend plus."""
    writes = [
        UpdateOne({"_id": summary["code"]}, {"$set": {**summary, "seenAt": seen_at}}, upsert=True)
        for summary in summaries
    ]
    db[COLLECTION].bulk_write(writes, ordered=False)
    removed = db[COLLECTION].delete_many({"seenAt": {"$lt": seen_at}}).deleted_count
    return {"sheets": len(summaries), "removed": removed}


def codes_to_detail(db: Database, limit: int) -> list[str]:
    """Les `limit` fiches à détailler : jamais détaillées d'abord (`detailsSeenAt` absent), puis les plus anciennes."""
    if limit <= 0:
        return []  # `limit(0)` voudrait dire « sans limite » pour MongoDB
    cursor = db[COLLECTION].find({}, {"_id": 1}).sort([("detailsSeenAt", ASCENDING), ("_id", ASCENDING)]).limit(limit)
    return [document["_id"] for document in cursor]


def refresh_details(db: Database, client, codes: list[str], now: datetime) -> dict:
    """Détaille chaque fiche ; une fiche en échec est passée (retentée au lot suivant)."""
    detailed, failed = 0, 0
    for code in codes:
        try:
            raw = client.get_json(f"{SHEETS_PATH}/{code}", {})
        except (ApiUnavailableError, requests.HTTPError) as error:
            log.warning("fiche %s non détaillée : %s", code, error)
            failed += 1
            continue
        details = build_details(raw if isinstance(raw, dict) else {})
        db[COLLECTION].update_one({"_id": code}, {"$set": {**details, "detailsSeenAt": now}})
        detailed += 1
    return {"detailed": detailed, "failed": failed}


def refresh_sheets(db: Database, client, now: datetime, details_per_run: int = DETAILS_PER_RUN) -> dict:
    """Étape 1 (liste, vérifiée avant écriture) puis étape 2 (un lot de détails). Lève si la liste est incomplète."""
    summaries = build_summaries(client.get_json(SHEETS_PATH, {"champs": SUMMARY_FIELDS}))
    check_summaries(summaries)
    stored = store_summaries(db, summaries, now)
    details = refresh_details(db, client, codes_to_detail(db, details_per_run), now)
    return {**stored, **details}


def _items(value) -> list[dict]:
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


def _labels(value) -> list[str]:
    return [label for item in _items(value) if (label := clean_text(item.get("libelle")))]


def main() -> int:
    from src.config import france_travail_credentials
    from src.database import open_database
    from src.france_travail.client import build_rome_client

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    client = build_rome_client(france_travail_credentials())
    with open_database() as db:
        try:
            summary = refresh_sheets(db, client, naive_utc_now())
        except IncompleteSheetsError as error:
            log.error("fiches métiers non mises à jour : %s", error)
            return 1
    log.info(
        "fiches métiers ROME : %d résumés, %d retirées, %d détaillées, %d en échec",
        summary["sheets"],
        summary["removed"],
        summary["detailed"],
        summary["failed"],
    )
    # Un lot entièrement en échec signale une panne de l'API, pas une fiche isolée.
    return 1 if summary["failed"] and not summary["detailed"] else 0


if __name__ == "__main__":
    sys.exit(main())
