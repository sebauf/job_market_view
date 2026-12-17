"""Clé de rapprochement d'une offre publiée par plusieurs sources.

Une même annonce circule d'un site à l'autre : un recruteur la dépose chez
France Travail, un agrégateur (Adzuna) la reprend, une collectivité la publie
aussi sur Choisir le service public. La clé réunit les offres qui ont **le
même intitulé, le même employeur et le même département** :

    "aide soignant|ehpad les tilleuls|75"

- intitulé replié (`fold` : casse, accents, ponctuation) et privé de la
  mention de genre (« H/F », « (F/H/X) »), que chaque site écrit à sa façon ;
- employeur par sa clé de regroupement (refine/company : formes juridiques,
  « France » final) ;
- département de la normalisation du lieu.

**Pas de clé sans employeur ni département** : deux offres « Aide-soignant
H/F » à Paris sans nom d'entreprise peuvent venir de deux hôpitaux. Masquer
une vraie offre coûte plus cher que d'en montrer une deux fois : dans le
doute, aucun rapprochement. Limite assumée : une offre anonyme chez France
Travail et nommée ailleurs n'est pas rapprochée.
"""
import re

from src.refine.text import fold

# Mention de genre une fois repliée : « h f », « f h », « h f x », « f h n ».
_GENDER = re.compile(r"\b(?:h f|f h)(?: [xn])?\b")
_SPACES = re.compile(r"\s+")


def folded_title(title: str) -> str:
    """« Aide-Soignant (H/F) » → « aide soignant »."""
    return _SPACES.sub(" ", _GENDER.sub(" ", fold(title))).strip()


def dedup_key(title: object, company_key: str | None, departement: str | None) -> str | None:
    """Clé `intitulé|employeur|département`, `None` s'il manque l'un des trois."""
    if not isinstance(title, str) or not company_key or not departement:
        return None
    title_part = folded_title(title)
    return f"{title_part}|{company_key}|{departement}" if title_part else None
