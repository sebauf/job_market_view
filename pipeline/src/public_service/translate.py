"""Traduction d'une ligne du fichier « offres diffusées sur Choisir le service public »
au format des offres France Travail ; fonctions pures.

Source : jeu de données data.gouv.fr « Les offres diffusées sur Choisir le
Service Public » (DGAFP, Licence Ouverte 2.0), un CSV `;` en UTF-8, mis à
jour chaque semaine, qui cumule **toutes les offres publiées depuis le 1er
janvier** (330 820 lignes au 22 novembre 2026, dont 33 299 encore en ligne).
Colonnes utiles et taux de remplissage relevés sur ce fichier :

    Référence                                 100 %  "O033260101000001", "2026-2150602"
    Intitulé du poste                         100 %
    Organisme de rattachement                 100 %  "Communes", "Conseils régionaux" (catégorie, pas un nom)
    Employeur                                  15 %  "Ville de Paris", parfois sur plusieurs lignes
    Versant                                    95 %  "Fonction Publique Territoriale"…
    Métier                                    100 %  métier du RMFP (pas un code ROME)
    Catégorie                                  98 %  "Catégorie C (employé)"
    Nature de l'emploi                        100 %  "Emploi ouvert aux titulaires et aux contractuels"
    Nature de contrat                           8 %  "CDI", "CDD d'1 an", "CDD de 3 ans"
    Durée du contrat                           11 %  "12 mois"
    Localisation du poste                      99 %  "Creuse (23)"
    Lieu d'affectation                         89 %  "La Valette : 23320 Saint-Vaury"
    Lieu d'affectation (sans géolocalisation)  96 %  "Saint-Vaury", "75007 Paris"
    Temps Plein                                92 %  "Oui" / "Non"
    Date de première publication              100 %  "01/01/2026"
    Date de début / fin de publication…        95 %

Choix de traduction :

- **pas de salaire** (le fichier n'en donne pas), **pas de code ROME** (le
  métier est celui du répertoire de la fonction publique, gardé en
  `appellationlibelle`, que la recherche texte lit) ;
- l'offre est en ligne jusqu'au lendemain de sa **date de fin de
  publication** (`expiresAt`) ; sans cette date, elle n'est pas reprise ;
- contrat : CDI ou CDD seulement quand le fichier le dit (« Nature de
  contrat »), ou CDD quand le poste est réservé aux contractuels avec une
  durée ; un poste ouvert aux titulaires n'a pas de contrat de droit privé
  et reste sans catégorie (`unknown`) ;
- identifiant : `csp-` et une empreinte de la référence, dont la forme
  varie d'un employeur à l'autre (tirets, espaces).
"""
import hashlib
import re
from datetime import datetime, timedelta

from src.collect.partner_store import PartnerOffer, api_date
from src.refine.text import fold
from src.sources import PUBLIC_SERVICE

ID_PREFIX = "csp-"
PARTNER_NAME = "Choisir le service public"
DATE_FORMAT = "%d/%m/%Y"
CONTRACTORS_ONLY = "emploi ouvert uniquement aux contractuels"
# Durée maximale de publication retenue. 93 % des offres du fichier du
# 22 novembre 2026 sont publiées moins de 3 mois, 99,7 % moins de 6 ; au-delà
# (jusqu'au 31/12/9999), la date de fin est un défaut de saisie, pas une
# offre ouverte pour des années.
MAX_PUBLICATION = timedelta(days=183)

_DEPARTEMENT = re.compile(r"\((\d{2,3}|2[AB])\)\s*$", re.IGNORECASE)
_POSTAL_CODE = re.compile(r"\b(\d{5})\b")
# « 75007 Paris », « …, 35000 RENNES », « 35033 Rennes cedex 9 » : la commune suit le code postal.
_CEDEX = re.compile(r"\s+cedex\b.*$", re.IGNORECASE)
_COMMUNE_AFTER_POSTAL_CODE = re.compile(r"\b\d{5}\s+([^,\d]+?)(?:\s+cedex\b.*)?\s*$", re.IGNORECASE)
# « CDD d'1 an », « CDD de 3 ans », « CDD de 6 mois », « 12 mois ».
_DURATION = re.compile(r"(\d+)\s*(an|ans|mois)\b", re.IGNORECASE)

# Libellés repris dans la description, dans cet ordre.
_DESCRIPTION_FIELDS = (
    ("Versant", "Versant"),
    ("Organisme de rattachement", "Organisme"),
    ("Métier", "Métier"),
    ("Catégorie", "Catégorie"),
    ("Statut du poste", "Statut du poste"),
    ("Nature de l'emploi", "Nature de l'emploi"),
    ("Date de vacance de l'emploi", "Poste vacant le"),
    ("Niveau d'études", "Niveau d'études"),
    ("Niveau d'expérience min. requis", "Expérience"),
    ("Télétravail", "Télétravail"),
    ("Management", "Management"),
    ("Langues", "Langues"),
    ("Compétences attendues", "Compétences attendues"),
    ("Documents à transmettre", "Documents à transmettre"),
)


def offer_id(reference: str) -> str:
    return ID_PREFIX + hashlib.sha1(reference.strip().encode("utf-8")).hexdigest()[:16]


def parse_date(value: object) -> datetime | None:
    """« 31/01/2026 » → 2026-01-31 00:00, `None` si vide ou illisible."""
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return datetime.strptime(value.strip(), DATE_FORMAT)
    except ValueError:
        return None


def publication_end(row: dict, published: datetime) -> datetime | None:
    """Fin de publication : le lendemain 0 h de la date annoncée (l'offre est en ligne ce jour-là),
    au plus `MAX_PUBLICATION` après `published`."""
    end = parse_date(row.get("Date de fin de publication par défaut"))
    if end is None:
        return None
    limit = published + MAX_PUBLICATION
    return limit if end >= limit else end + timedelta(days=1)


def to_partner_offer(row: dict) -> PartnerOffer | None:
    """La ligne traduite, ou `None` sans référence, intitulé, date de publication ou date de fin."""
    reference = _text(row.get("Référence"))
    title = _text(row.get("Intitulé du poste"))
    created = parse_date(row.get("Date de première publication"))
    if reference is None or title is None or created is None:
        return None
    # Début de la publication en cours (une republication le repousse) ; la
    # date d'actualisation reste la première publication : le début annoncé
    # est parfois à venir, et une date future fausserait le tri de la liste.
    started = max(created, parse_date(row.get("Date de début de publication par défaut")) or created)
    expires_at = publication_end(row, started)
    if expires_at is None:
        return None
    identifier = offer_id(reference)
    payload = {
        "id": identifier,
        "reference": reference,
        "intitule": title,
        "description": description(row),
        "dateCreation": api_date(created),
        "dateActualisation": api_date(created),
        "appellationlibelle": _text(row.get("Métier")),
        "lieuTravail": work_place(row),
        "qualificationLibelle": _text(row.get("Catégorie")),
        "experienceLibelle": _text(row.get("Niveau d'expérience min. requis")),
        "secteurActiviteLibelle": _text(row.get("Versant")),
        "origineOffre": {"origine": "2", "partenaires": [{"nom": PARTNER_NAME}]},
        **contract(row),
    }
    employer = _first_line(row.get("Employeur"))
    if employer is not None:
        payload["entreprise"] = {"nom": employer}
    full_time = fold(row.get("Temps Plein") or "")
    if full_time in ("oui", "non"):
        payload["dureeTravailLibelleConverti"] = "Temps plein" if full_time == "oui" else "Temps partiel"
    payload = {key: value for key, value in payload.items() if value is not None}
    return PartnerOffer(PUBLIC_SERVICE, identifier, payload, row, expires_at)


def work_place(row: dict) -> dict:
    """« Creuse (23) » + « La Valette : 23320 Saint-Vaury » → libellé « 23 - Saint-Vaury », code postal 23320."""
    match = _DEPARTEMENT.search(row.get("Localisation du poste") or "")
    commune = commune_name(row.get("Lieu d'affectation (sans géolocalisation)"))
    postal = _POSTAL_CODE.search(row.get("Lieu d'affectation") or "")
    place: dict = {"codePostal": postal.group(1)} if postal else {}
    if match:
        place["libelle"] = f"{match.group(1).upper()} - {commune or 'Inconnu'}"
    elif commune:
        place["libelle"] = commune
    return place


def commune_name(value: object) -> str | None:
    """« 75007 Paris » → « Paris » ; une adresse complète sans code postal n'est pas un nom de commune."""
    text = _text(value)
    if text is None:
        return None
    match = _COMMUNE_AFTER_POSTAL_CODE.search(text)
    if match:
        return _text(match.group(1))
    return None if "," in text else _text(_CEDEX.sub("", text))


def contract(row: dict) -> dict:
    """`typeContrat` (CDI, CDD) et un libellé au format « CDD - 12 Mois » quand le fichier le permet."""
    nature = _text(row.get("Nature de contrat")) or ""
    duration = _duration_label(nature) or _duration_label(row.get("Durée du contrat") or "")
    folded = fold(nature)
    if folded.startswith("cdi"):
        return {"typeContrat": "CDI", "typeContratLibelle": "CDI"}
    if folded.startswith("cdd") or (fold(row.get("Nature de l'emploi") or "") == fold(CONTRACTORS_ONLY) and duration):
        return {"typeContrat": "CDD", "typeContratLibelle": f"CDD - {duration}" if duration else "CDD"}
    return {"typeContratLibelle": _text(row.get("Nature de l'emploi"))}


def description(row: dict) -> str | None:
    lines = []
    for column, label in _DESCRIPTION_FIELDS:
        value = _text(row.get(column))
        if value is not None:
            lines.append(f"{label} : {value}")
    return "\n".join(lines) or None


def _duration_label(text: str) -> str | None:
    match = _DURATION.search(text)
    if not match:
        return None
    unit = "Mois" if fold(match.group(2)) == "mois" else "An(s)"
    return f"{int(match.group(1))} {unit}"


def _first_line(value: object) -> str | None:
    text = _text(value)
    return _text(text.splitlines()[0]) if text else None


def _text(value: object) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None
