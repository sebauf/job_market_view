"""Lecture de l'en-tête `Content-Range` des recherches d'offres.

L'API renvoie au plus 150 offres par appel ; le nombre total d'offres qui
répondent aux filtres n'est donné que dans cet en-tête, sous la forme
`offres 0-149/48213`. C'est lui qui décide s'il faut paginer ou redécouper une
tranche.
"""
import re

_CONTENT_RANGE = re.compile(r"^\s*\w+\s+\d+-\d+/(\d+)\s*$")


def parse_total(header: str | None) -> int | None:
    """Total annoncé par l'en-tête, ou None s'il est absent ou illisible."""
    if not header:
        return None
    match = _CONTENT_RANGE.match(header)
    return int(match.group(1)) if match else None
