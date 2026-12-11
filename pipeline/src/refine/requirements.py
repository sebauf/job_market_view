"""Ce qu'une offre demande au candidat et ce qu'elle annonce du poste.

Fonctions pures, lues par l'agrégat `aggregate/job_profiles` : rien n'est
écrit dans l'offre, la règle se rejoue sur le stock à chaque photographie.

Champs de l'API Offres d'emploi v2 lus (documentation de l'API, formes non
encore relevées sur la base de production — cf. pipeline/README.md, « Non
vérifié contre l'API réelle ») :

    competences              [{code, libelle, exigence: "E" | "S"}]
    qualitesProfessionnelles [{libelle, description}]
    permis                   [{libelle, exigence}]
    langues                  [{libelle, exigence}]
    experienceExige          "D" (débutant accepté) | "S" (souhaitée) | "E" (exigée)
    dureeTravailLibelle      "35H/semaine\\nTravail en journée" : la première
                             ligne est la durée (cf. refine/contract), les
                             suivantes l'organisation du travail

Un élément est rendu sous la forme `{key, label, required}` : `key` regroupe
les variantes d'un même élément (code de compétence s'il existe, sinon le
libellé plié par `fold`), `label` est le libellé tel que publié, `required`
dit si l'offre l'exige (`exigence == "E"`) plutôt que le souhaiter.
"""
from src.refine.text import fold

KIND_SKILL = "skills"
KIND_QUALITY = "qualities"
KIND_LICENCE = "licences"
KIND_LANGUAGE = "languages"
KIND_SCHEDULE = "schedules"
KIND_EXPERIENCE = "experience"
KINDS = (KIND_SKILL, KIND_QUALITY, KIND_LICENCE, KIND_LANGUAGE, KIND_SCHEDULE, KIND_EXPERIENCE)

# Code `exigence` de l'API : l'élément est exigé (sinon souhaité).
REQUIRED = "E"

# `experienceExige` de l'API -> (clé, libellé affiché).
EXPERIENCE_LEVELS = {
    "D": ("beginner", "Débutant accepté"),
    "S": ("wanted", "Expérience souhaitée"),
    "E": ("required", "Expérience exigée"),
}

# Points de suspension ajoutés par l'API quand elle tronque un libellé
# (« Travail posté (2x8, 3x8, 5x8, etc.)... »).
_TRUNCATION = ("...", "…")


def offer_requirements(payload: dict) -> dict[str, list[dict]]:
    """Les éléments de chaque genre (`KINDS`) d'une offre, sans doublon de clé ; ne lève jamais."""
    return {
        KIND_SKILL: _items(payload.get("competences"), use_code=True),
        KIND_QUALITY: _items(payload.get("qualitesProfessionnelles"), use_code=False),
        KIND_LICENCE: _items(payload.get("permis"), use_code=False),
        KIND_LANGUAGE: _items(payload.get("langues"), use_code=False),
        KIND_SCHEDULE: schedule_items(payload.get("dureeTravailLibelle")),
        KIND_EXPERIENCE: experience_items(payload.get("experienceExige")),
    }


def schedule_items(label: object) -> list[dict]:
    """Organisation du travail : les lignes de `dureeTravailLibelle` après la durée."""
    if not isinstance(label, str):
        return []
    lines = [line.strip() for line in label.replace("\\n", "\n").split("\n")[1:]]
    return _unique(_item(None, _without_truncation(line), required=False) for line in lines)


def experience_items(code: object) -> list[dict]:
    """Niveau d'expérience demandé, s'il est connu."""
    if code not in EXPERIENCE_LEVELS:
        return []
    key, label = EXPERIENCE_LEVELS[code]
    return [{"key": key, "label": label, "required": code == REQUIRED}]


def _items(raw: object, use_code: bool) -> list[dict]:
    if not isinstance(raw, list):
        return []
    return _unique(
        _item(entry.get("code") if use_code else None, entry.get("libelle"), entry.get("exigence") == REQUIRED)
        for entry in raw
        if isinstance(entry, dict)
    )


def _item(code: object, label: object, required: bool) -> dict | None:
    if not isinstance(label, str) or not label.strip():
        return None
    label = " ".join(label.split())
    key = str(code).strip() if isinstance(code, (str, int)) and str(code).strip() else fold(label)
    return {"key": key, "label": label, "required": required} if key else None


def _unique(items) -> list[dict]:
    """Une offre qui cite deux fois la même clé ne compte qu'une fois ; exigée si l'une l'exige."""
    by_key: dict[str, dict] = {}
    for item in items:
        if item is None:
            continue
        kept = by_key.setdefault(item["key"], item)
        kept["required"] = kept["required"] or item["required"]
    return list(by_key.values())


def _without_truncation(line: str) -> str:
    for mark in _TRUNCATION:
        if line.endswith(mark):
            return line[: -len(mark)].rstrip()
    return line
