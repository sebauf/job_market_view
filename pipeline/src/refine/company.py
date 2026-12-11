"""Normalisation de l'entreprise : nom affiché, clé de regroupement, origine, intermédiaire.

    company: {name, key, status, via, intermediary}

Champs de l'API lus, formes relevées (décembre 2026) :

    entreprise.nom                  "SYNERGIE", "Appel Médical", "MANPOWER FRANCE"
    origineOffre.origine            "1" : saisie chez France Travail ; "2" : partenaire
    origineOffre.partenaires[].nom  "DIRECTEMPLOI", "INDEED", "STAFFSANTE"…
    codeNAF                         "78.20Z" (activité de l'établissement, nomenclature INSEE)

## Nom absent (23 % des offres en décembre 2026)

Rien n'est deviné ni extrait de la description : `name` et `key` restent
`None`, et `status` dit pourquoi le nom manque :

- `named` : `entreprise.nom` est renseigné ;
- `anonymous` : offre saisie chez France Travail, recruteur anonyme ;
- `partner_unnamed` : offre reprise d'un partenaire (job board, agrégateur)
  qui ne transmet pas le nom. `via` nomme ce partenaire, pour l'affichage
  (« Entreprise non communiquée (offre DirectEmploi) »).

## Clé de regroupement

`key` replie les variantes d'écriture d'un même nom (60 994 noms distincts) :
« Synergie » et « SYNERGIE », « Appel Médical » et « Appel Medical »,
« MANPOWER FRANCE » et « Manpower ». Minuscules, sans accents, ponctuation et
espaces réduits, puis retrait des formes juridiques (SAS, SARL, SA, EURL…) et
d'un « France » final. **Pas de table d'alias** : deux noms vraiment
différents d'un même groupe (« Adecco Medical », « Adecco ») restent deux clés.
`name` garde le nom tel que publié.

## Intermédiaire

`intermediary` signale un recruteur qui n'est pas l'employeur final :
code NAF en 78 (« activités liées à l'emploi » : intérim, placement), ou en
85 (enseignement) pour une offre en alternance (école qui recrute des
alternants pour des entreprises). Limites connues :

- le code NAF manque sur environ 20 % des offres (97 288 en décembre 2026) :
  `intermediary` vaut alors `False`, faute de preuve, et non « inconnu » ;
- le NAF publié est parfois celui du client et non de l'agence (« Adecco
  Medical » en 86 ou 87, environ 3 000 offres) : ces offres ne sont pas
  repérées.
"""
import re

from src.refine.text import fold

STATUS_NAMED = "named"
STATUS_ANONYMOUS = "anonymous"
STATUS_PARTNER_UNNAMED = "partner_unnamed"

# Valeur de `origineOffre.origine` pour une offre reprise d'un partenaire
# (« 1 » : saisie chez France Travail), référentiel de l'API Offres d'emploi v2.
PARTNER_ORIGIN = "2"

# Divisions de la NAF rév. 2 (INSEE) : 78 « Activités liées à l'emploi »
# (78.10Z placement, 78.20Z travail temporaire, 78.30Z autre mise à
# disposition), 85 « Enseignement ».
EMPLOYMENT_SERVICES_NAF_DIVISION = "78"
EDUCATION_NAF_DIVISION = "85"

# Formes juridiques retirées en fin de nom, une fois le nom replié (« S.A.S. »
# devient « sas » : les points sont retirés avant le repli).
LEGAL_FORMS = frozenset(
    {"sa", "sas", "sasu", "sarl", "eurl", "sca", "sci", "snc", "scop", "scic", "selarl", "selas", "gie"}
)
COUNTRY_SUFFIX = "france"
# « Électricité de France », « Île-de-France Mobilités » : après une
# préposition, « France » fait partie du nom et reste.
_PREPOSITIONS = frozenset({"de", "d", "du", "des", "en"})
_DOTS = re.compile(r"\.")


def normalize_company(payload: dict, work_study: bool) -> dict:
    """Entreprise d'une offre (payload de l'API) ; `work_study` vient du contrat. Ne lève pas."""
    name = _text((payload.get("entreprise") or {}).get("nom"))
    origin = payload.get("origineOffre") or {}
    via = _first_partner_name(origin.get("partenaires"))
    return {
        "name": name,
        "key": company_key(name) if name else None,
        "status": company_status(name, origin.get("origine"), via),
        "via": via,
        "intermediary": is_intermediary(payload.get("codeNAF"), work_study),
    }


def company_status(name: str | None, origin: object, via: str | None) -> str:
    """`named`, sinon `partner_unnamed` pour une offre de partenaire (origine « 2 », ou
    partenaire cité quand l'origine manque), sinon `anonymous`."""
    if name:
        return STATUS_NAMED
    if origin == PARTNER_ORIGIN or (origin is None and via is not None):
        return STATUS_PARTNER_UNNAMED
    return STATUS_ANONYMOUS


def company_key(name: str) -> str:
    """Nom replié pour regrouper les variantes : « MANPOWER FRANCE » → « manpower »,
    « Appel Médical » → « appel medical ». Jamais vide pour un nom non vide."""
    words = fold(_DOTS.sub("", name)).split()
    while len(words) > 1 and _is_removable_suffix(words):
        words.pop()
    return " ".join(words) or fold(name)


def is_intermediary(naf_code: object, work_study: bool) -> bool:
    """Agence d'intérim ou de placement (NAF 78), ou école qui recrute des alternants (NAF 85)."""
    if not isinstance(naf_code, str):
        return False
    division = naf_code.strip()[:2]
    return division == EMPLOYMENT_SERVICES_NAF_DIVISION or (division == EDUCATION_NAF_DIVISION and work_study)


def _is_removable_suffix(words: list[str]) -> bool:
    last = words[-1]
    if last in LEGAL_FORMS:
        return True
    return last == COUNTRY_SUFFIX and words[-2] not in _PREPOSITIONS


def _first_partner_name(partners: object) -> str | None:
    if not isinstance(partners, list) or not partners or not isinstance(partners[0], dict):
        return None
    return _text(partners[0].get("nom"))


def _text(value: object) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None
