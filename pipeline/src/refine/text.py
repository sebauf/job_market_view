"""Outils de texte partagés par les règles de normalisation."""
import re
import unicodedata

_NON_ALPHANUMERIC = re.compile(r"[^a-z0-9]+")


def fold(text: str) -> str:
    """Forme de comparaison : sans accents, en minuscules, ponctuation réduite à un espace.

    « Île-de-France », « Ile-de-France » et « ILE DE FRANCE » donnent tous
    « ile de france » : les libellés de l'API varient sur ces points.
    """
    without_accents = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    return _NON_ALPHANUMERIC.sub(" ", without_accents.lower()).strip()


def parse_decimal(text: str) -> float | None:
    """« 1867.02 », « 26400,00 » ou « 1 800 » en nombre ; None si ce n'en est pas un."""
    cleaned = text.replace(" ", "").replace(" ", "").replace(",", ".")
    try:
        return float(cleaned)
    except ValueError:
        return None
