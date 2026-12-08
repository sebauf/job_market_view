"""Découpage du stock d'offres en tranches qu'une recherche peut rendre en entier.

Une recherche ne rend jamais plus de 1 150 offres. Pour tout récupérer, on
découpe sur la **date de création** (`minCreationDate` / `maxCreationDate`) :
une tranche trop pleine est coupée en deux moitiés de durée égale, jusqu'à
passer sous le plafond. Ce découpage sur une seule dimension a deux avantages
sur un découpage par département ou par métier : il couvre aussi les offres
sans département (lieu « France », étranger) ou sans code ROME, et il ne
dépend d'aucun référentiel.

Limite : des offres créées dans la même seconde (import en masse d'un
partenaire) ne se séparent plus dans le temps. Une tranche d'une seconde encore
trop pleine est alors découpée par département (les offres sans département
de cette seconde-là échappent à ce dernier recours : le contrôle de couverture
du balayage le verrait), et, si un département seul dépasse encore le plafond,
la tranche est déclarée **tronquée** : le balayage la récupère en partie et se
déclare incomplet, ce qui interdit de fermer des offres sur la foi de ce
balayage.

Les deux moitiés partagent leur instant de coupure : si l'API traite les deux
bornes comme incluses, une offre créée à cet instant est lue deux fois (sans
conséquence, l'écriture est idempotente) ; si elle en exclut une, l'autre
moitié la contient. Aucune offre ne tombe entre deux tranches.

Tout ce module est pur : ni réseau ni base.
"""
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from enum import Enum

# Tranche la plus courte qu'on accepte de couper en deux dans le temps : la
# résolution des filtres de date de l'API est la seconde.
MIN_TIME_SLICE = timedelta(seconds=1)
_API_DATE_FORMAT = "%Y-%m-%dT%H:%M:%SZ"


@dataclass(frozen=True)
class Slice:
    """Une recherche bornée : un intervalle de dates de création, éventuellement un département."""

    start: datetime
    end: datetime
    departement: str | None = None

    def filters(self) -> dict[str, str]:
        filters = {
            "minCreationDate": self.start.strftime(_API_DATE_FORMAT),
            "maxCreationDate": self.end.strftime(_API_DATE_FORMAT),
        }
        if self.departement is not None:
            filters["departement"] = self.departement
        return filters

    def can_split_in_time(self) -> bool:
        return self.end - self.start > MIN_TIME_SLICE

    def split_in_time(self) -> tuple["Slice", "Slice"]:
        middle = self.start + (self.end - self.start) / 2
        middle = middle.replace(microsecond=0)
        return replace(self, end=middle), replace(self, start=middle)

    def by_departement(self, departements: list[str]) -> list["Slice"]:
        return [replace(self, departement=code) for code in departements]


class Action(Enum):
    FETCH = "fetch"  # la tranche tient sous le plafond : paginer
    SPLIT = "split"  # trop pleine : la remplacer par des tranches plus petites
    FETCH_TRUNCATED = "fetch_truncated"  # indécoupable : lire ce qu'on peut, signaler


@dataclass(frozen=True)
class Decision:
    action: Action
    children: tuple[Slice, ...] = ()


def decide(slice_: Slice, total: int, max_results: int, departements: list[str]) -> Decision:
    """Que faire d'une tranche dont la recherche annonce `total` offres."""
    if total <= max_results:
        return Decision(Action.FETCH)
    if slice_.can_split_in_time():
        return Decision(Action.SPLIT, slice_.split_in_time())
    if slice_.departement is None and departements:
        return Decision(Action.SPLIT, tuple(slice_.by_departement(departements)))
    return Decision(Action.FETCH_TRUNCATED)


def root_slices(now: datetime, lookback: timedelta, window: timedelta) -> list[Slice]:
    """Fenêtres successives de durée `window` couvrant `[now - lookback, now]`.

    Partir de fenêtres d'un mois plutôt que d'une seule fenêtre de plusieurs
    années évite de dépendre d'une éventuelle limite de l'API sur l'étendue
    d'une recherche par dates, et économise les premières coupures.
    """
    now = now.replace(microsecond=0)
    slices = []
    start = now - lookback
    while start < now:
        end = min(start + window, now)
        slices.append(Slice(start, end))
        start = end
    return slices


def page_ranges(total: int, page_size: int, max_results: int) -> list[tuple[int, int]]:
    """Intervalles `(premier, dernier)` inclus à demander pour lire `total` offres."""
    readable = min(total, max_results)
    return [(first, min(first + page_size, readable) - 1) for first in range(0, readable, page_size)]
