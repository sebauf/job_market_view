"""Traduction d'une annonce Adzuna au format des offres France Travail ; fonctions pures.

Champs d'une annonce (documentation de l'API, décembre 2026) :

    id                  "4950123456" (chaîne)
    title, description  texte ; la description n'est qu'un extrait (~500 caractères)
    created             "2026-12-16T10:22:31Z"
    redirect_url        lien de suivi Adzuna vers l'annonce
    company             {"display_name": "Synergie"}
    location            {"display_name": "Nanterre, Hauts-de-Seine",
                         "area": ["France", "Ile-de-France", "Hauts-de-Seine", "Nanterre"]}
    latitude, longitude nombres
    category            {"label": "Emplois Informatique", "tag": "it-jobs"}
    contract_type       "permanent" | "contract" (absent si inconnu)
    contract_time       "full_time" | "part_time" (absent si inconnu)
    salary_min/max      brut annuel en euros
    salary_is_predicted "1" : estimation d'Adzuna, pas un salaire publié

**Pas de code ROME** : Adzuna classe en une trentaine de catégories qui ne
se traduisent pas en métiers. Ces offres n'apparaissent donc pas dans le
filtre par métier ; la recherche texte et les autres filtres les trouvent.

Choix de traduction :

- un salaire **estimé** (`salary_is_predicted`) n'est pas repris : ce
  n'est pas ce que l'employeur publie ;
- le salaire publié devient un libellé « Annuel de … Euros à … Euros »,
  que la normalisation lit comme ceux de France Travail (brut annuel) ;
- le lieu est lu dans `area`, du plus précis au plus large : un nom de
  département donne « 92 - Nanterre », une région seule son nom ; la
  normalisation fait le reste (refine/geography).
"""
import html
import re
from datetime import datetime, timedelta, timezone

from src.collect.partner_store import PartnerOffer, api_date
from src.refine.regions import DEPARTEMENT_NAMES
from src.refine.text import fold
from src.sources import ADZUNA

ID_PREFIX = "adzuna-"
PARTNER_NAME = "Adzuna"
# Adzuna ne dit pas quand une annonce est retirée, et le quota ne permet pas
# de relire le stock. Hypothèse : une annonce reste en ligne 30 jours, l'ordre
# de grandeur des offres France Travail (durée de vie médiane de quelques
# semaines). À confronter à `lifetime` des statistiques France Travail.
ASSUMED_LIFETIME = timedelta(days=30)

_CONTRACT_TYPES = {"permanent": "CDI", "contract": "CDD"}
_WORKING_TIMES = {"full_time": "Temps plein", "part_time": "Temps partiel"}
_DEPARTEMENT_BY_FOLDED_NAME = {fold(name): code for code, name in DEPARTEMENT_NAMES.items()}
_TAGS = re.compile(r"<[^>]+>")
_SPACES = re.compile(r"[ \t]+")


def to_partner_offer(ad: dict) -> PartnerOffer | None:
    """L'annonce traduite, ou `None` si elle n'a ni identifiant, ni intitulé, ni date."""
    ad_id = str(ad.get("id") or "").strip()
    title = plain_text(ad.get("title"))
    created = parse_created(ad.get("created"))
    if not ad_id.isalnum() or title is None or created is None:
        return None
    offer_id = f"{ID_PREFIX}{ad_id}"
    payload = {
        "id": offer_id,
        "intitule": title,
        "description": plain_text(ad.get("description")),
        "dateCreation": api_date(created),
        "dateActualisation": api_date(created),
        "lieuTravail": work_place(ad),
        "secteurActiviteLibelle": plain_text((ad.get("category") or {}).get("label")),
        "origineOffre": {
            "origine": "2",
            "urlOrigine": ad.get("redirect_url"),
            "partenaires": [{"nom": PARTNER_NAME}],
        },
    }
    company = plain_text((ad.get("company") or {}).get("display_name"))
    if company is not None:
        payload["entreprise"] = {"nom": company}
    contract = _CONTRACT_TYPES.get(ad.get("contract_type"))
    if contract is not None:
        payload["typeContrat"] = contract
        payload["typeContratLibelle"] = contract
    working_time = _WORKING_TIMES.get(ad.get("contract_time"))
    if working_time is not None:
        payload["dureeTravailLibelleConverti"] = working_time
    salary = salary_label(ad.get("salary_min"), ad.get("salary_max"), ad.get("salary_is_predicted"))
    if salary is not None:
        payload["salaire"] = {"libelle": salary}
    payload = {key: value for key, value in payload.items() if value is not None}
    return PartnerOffer(ADZUNA, offer_id, payload, ad, created + ASSUMED_LIFETIME)


def parse_created(value: object) -> datetime | None:
    """« 2026-12-16T10:22:31Z » en UTC naïf, `None` si illisible."""
    if not isinstance(value, str):
        return None
    try:
        moment = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if moment.tzinfo is not None:
        moment = moment.astimezone(timezone.utc).replace(tzinfo=None)
    return moment


def plain_text(value: object) -> str | None:
    """Texte sans balises HTML ni entités (« <strong>Java</strong> &amp; » → « Java & »)."""
    if not isinstance(value, str):
        return None
    text = _SPACES.sub(" ", html.unescape(_TAGS.sub("", value))).strip()
    return text or None


def work_place(ad: dict) -> dict:
    """`lieuTravail` au format France Travail, lu dans `location.area` du plus précis au plus large."""
    location = ad.get("location") or {}
    area = [part for part in location.get("area") or [] if isinstance(part, str) and part.strip()]
    place = {"latitude": ad.get("latitude"), "longitude": ad.get("longitude")}
    for depth in range(len(area) - 1, 0, -1):
        departement = _DEPARTEMENT_BY_FOLDED_NAME.get(fold(area[depth]))
        if departement is not None:
            commune = area[depth + 1] if depth + 1 < len(area) else area[depth]
            return place | {"libelle": f"{departement} - {commune.strip()}"}
    # Pas de département : la région (deuxième niveau), sinon le libellé affiché.
    label = area[1] if len(area) > 1 else location.get("display_name")
    return place | {"libelle": label.strip() if isinstance(label, str) else None}


def salary_label(minimum: object, maximum: object, predicted: object) -> str | None:
    """« Annuel de 30000.0 Euros à 35000.0 Euros », `None` sans salaire publié."""
    if str(predicted).strip() == "1":
        return None
    low, high = _amount(minimum), _amount(maximum)
    if low is None:
        low, high = high, None
    if low is None:
        return None
    if high is None or high == low:
        return f"Annuel de {low:.1f} Euros"
    # Bornes gardées telles que publiées : la normalisation signale une
    # fourchette inversée (`min_above_max`).
    return f"Annuel de {low:.1f} Euros à {high:.1f} Euros"


def _amount(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value <= 0:
        return None
    return float(value)
