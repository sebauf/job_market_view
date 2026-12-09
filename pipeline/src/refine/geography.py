"""Normalisation du lieu de travail (`lieuTravail` de l'API).

Formes relevées dans les offres (novembre 2026) :

    {"libelle": "76 - Sandouville", "latitude": 49.49, "longitude": 0.31,
     "codePostal": "76430", "commune": "76660"}           précis à la commune
    {"libelle": "33 - LIBOURNE", "latitude": 44.91, ..., "codePostal": "33500"}
                                                          commune nommée, sans code INSEE
    {"libelle": "24 - BERGERAC", "latitude": "44.85", ...}  coordonnées en texte
    {"libelle": "30 - Inconnu"}                           département seul
    {"libelle": "972 - Martinique"}                       département d'outre-mer seul
    {"libelle": "Ile-de-France"}                          région seule
    {"libelle": "France"}                                 pays entier
    {"libelle": "Monaco", "codePostal": "99999"}          étranger

Le résultat dit **jusqu'où** l'offre est localisée (`level`) : un tableau de
bord par département peut compter une offre localisée à la commune ou au
département, pas une offre localisée seulement à la région.

- `communeCode` est le code INSEE (COG), pas le code postal : c'est lui qui
  donne le département sans ambiguïté (un code postal peut couvrir plusieurs
  départements, et 2A/2B n'existent pas en code postal).
- Les arrondissements de Paris, Lyon et Marseille gardent leur code
  (75115, 69383, 13205...) : le département s'en déduit de la même façon.
- Les coordonnées sont celles de l'API, contrôlées mais jamais inventées : pas
  de géocodage ici (il faudrait un référentiel de communes et du réseau).
"""
import re

from src.refine.regions import (
    DEPARTEMENT_REGION,
    FOREIGN_DEPARTEMENT,
    OVERSEAS_COLLECTIVITIES,
    REGION_NAMES,
)
from src.refine.text import fold

LEVEL_COMMUNE = "commune"
LEVEL_DEPARTEMENT = "departement"
LEVEL_REGION = "region"
LEVEL_COUNTRY = "country"
LEVEL_FOREIGN = "foreign"
LEVEL_UNKNOWN = "unknown"

# Code postal que l'API donne aux lieux hors de France (ex. Monaco).
FOREIGN_POSTAL_CODE = "99999"
# Libellé de commune que l'API met quand elle ne connaît que le département.
UNKNOWN_PLACE = "inconnu"
COUNTRY_LABELS = frozenset({"france", "france entiere"})

# « 76 - Sandouville », « 2A - Ajaccio », « 974 - Saint-Denis ».
_DEPARTEMENT_LABEL = re.compile(r"^\s*(\d{2,3}|2[AB])\s*-\s*(.*?)\s*$", re.IGNORECASE)
_REGION_BY_FOLDED_NAME = {fold(name): code for code, name in REGION_NAMES.items()} | {
    fold("Réunion"): "04",
}


def departement_of_commune(commune_code: str) -> str:
    """Département d'un code commune INSEE : 3 caractères outre-mer (97x), 2 sinon (dont 2A, 2B)."""
    return commune_code[:3] if commune_code.startswith("97") else commune_code[:2]


def normalize_location(lieu: dict | None) -> dict:
    """Lieu de travail normalisé ; ne lève jamais, même sur un lieu vide ou inattendu."""
    lieu = lieu or {}
    label = (lieu.get("libelle") or "").strip()
    commune_code = _clean_code(lieu.get("commune"))
    postal_code = _clean_code(lieu.get("codePostal"))
    latitude, longitude = coordinates(lieu.get("latitude"), lieu.get("longitude"))
    base = {
        "label": label or None,
        "communeCode": None,
        "placeName": None,
        "postalCode": postal_code,
        "departementCode": None,
        "regionCode": None,
        "regionName": None,
        "latitude": latitude,
        "longitude": longitude,
    }

    label_match = _DEPARTEMENT_LABEL.match(label)
    label_departement = label_match.group(1).upper() if label_match else None
    place_name = _place_name(label_match.group(2)) if label_match else None
    if _is_foreign(commune_code, label_departement, postal_code):
        return base | {"level": LEVEL_FOREIGN, "placeName": place_name or label or None}
    if commune_code:
        commune = {"level": LEVEL_COMMUNE, "communeCode": commune_code, "placeName": place_name}
        return base | commune | _with_region(departement_of_commune(commune_code))
    if label_departement:
        return base | {"level": LEVEL_DEPARTEMENT, "placeName": place_name} | _with_region(label_departement)

    folded = fold(label)
    if folded in _REGION_BY_FOLDED_NAME:
        region = _REGION_BY_FOLDED_NAME[folded]
        return base | {"level": LEVEL_REGION, "regionCode": region, "regionName": REGION_NAMES[region]}
    if folded in COUNTRY_LABELS:
        return base | {"level": LEVEL_COUNTRY}
    return base | {"level": LEVEL_UNKNOWN}


def coordinates(latitude: object, longitude: object) -> tuple[float | None, float | None]:
    """Coordonnées WGS84 valides, ou (None, None).

    L'API envoie des nombres ou des chaînes (« 44.85 ») ; (0, 0) est un défaut
    de saisie (golfe de Guinée), pas un lieu de travail.
    """
    lat, lon = _to_float(latitude), _to_float(longitude)
    if lat is None or lon is None:
        return None, None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (lat == 0 and lon == 0):
        return None, None
    return lat, lon


def _is_foreign(commune_code: str | None, label_departement: str | None, postal_code: str | None) -> bool:
    return (
        (commune_code or "").startswith(FOREIGN_DEPARTEMENT)
        or label_departement == FOREIGN_DEPARTEMENT
        or postal_code == FOREIGN_POSTAL_CODE
    )


def _with_region(departement: str) -> dict:
    region = DEPARTEMENT_REGION.get(departement)
    known = region is not None or departement in OVERSEAS_COLLECTIVITIES
    return {
        "departementCode": departement if known else None,
        "regionCode": region,
        "regionName": REGION_NAMES.get(region) if region else None,
    }


def _place_name(raw: str) -> str | None:
    name = raw.strip()
    return None if not name or fold(name) == UNKNOWN_PLACE else name


def _clean_code(value: object) -> str | None:
    text = str(value).strip() if value is not None else ""
    return text or None


def _to_float(value: object) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        return float(str(value).replace(",", "."))
    except ValueError:
        return None
