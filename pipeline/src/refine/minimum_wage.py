"""SMIC horaire brut en vigueur à une date donnée — seul propriétaire de ces montants.

Une offre affiche le SMIC de sa date de création : une offre de mai 2026 au
SMIC de l'époque (12,02 €) n'est pas « sous le SMIC » parce que le SMIC a
été revalorisé depuis. Le contrôle compare donc le salaire au SMIC en vigueur
le jour de `payload.dateCreation`, et non au dernier montant connu.

Mayotte a son propre SMIC, en rattrapage progressif de celui de la métropole.

**À compléter à chaque revalorisation** : ajouter une ligne aux deux tables.
"""
from datetime import date

# (date d'effet, SMIC horaire brut en euros), par date croissante.
# Sources : décrets de revalorisation ; info.gouv.fr (« Le SMIC revalorisé au
# 1er janvier 2026 », « … le 1er juin 2026 ») et code.travail.gouv.fr /
# boss.gouv.fr pour le 1er décembre 2026 (+1,6 %).
MINIMUM_HOURLY_WAGES: tuple[tuple[date, float], ...] = (
    (date(2024, 1, 1), 11.65),
    (date(2024, 11, 1), 11.88),
    (date(2026, 1, 1), 12.02),
    (date(2026, 6, 1), 12.31),  # revalorisation anticipée, inflation au-delà de 2 %
    (date(2026, 12, 1), 12.51),
)
MINIMUM_HOURLY_WAGES_MAYOTTE: tuple[tuple[date, float], ...] = (
    (date(2024, 1, 1), 8.80),
    (date(2024, 11, 1), 8.98),
    (date(2026, 1, 1), 9.33),
    (date(2026, 6, 1), 9.56),
    (date(2026, 12, 1), 9.71),
)
# Code département de Mayotte (code officiel géographique INSEE).
MAYOTTE = "976"


def minimum_hourly_wage(created_on: date | None, departement_code: str | None) -> float:
    """SMIC horaire brut en vigueur le jour de création de l'offre, dans son département.

    Sans date, le dernier montant connu. Avant la première ligne de la table,
    le plus ancien : une offre aussi vieille est rare et le contrôle reste
    tolérant (cf. salary.MINIMUM_WAGE_TOLERANCE).
    """
    table = MINIMUM_HOURLY_WAGES_MAYOTTE if departement_code == MAYOTTE else MINIMUM_HOURLY_WAGES
    if created_on is None:
        return table[-1][1]
    in_force = [amount for effective_on, amount in table if effective_on <= created_on]
    return in_force[-1] if in_force else table[0][1]


def parse_creation_date(value: object) -> date | None:
    """« 2026-10-29T11:32:51.381Z » (payload.dateCreation) → date ; None si absente ou illisible."""
    if not isinstance(value, str) or len(value) < 10:
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None
