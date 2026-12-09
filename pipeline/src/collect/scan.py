"""Parcours de toutes les tranches d'un balayage : recherche, découpage, pagination.

Ne connaît ni la base ni HTTP : il reçoit un client (`search`) et une fonction
`on_offers` qui reçoit chaque page lue. C'est ce qui le rend testable avec un
faux client en mémoire.
"""
import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Protocol

import requests

from src.collect.slicing import Action, Slice, decide, page_ranges
from src.france_travail.client import MAX_RESULTS_PER_QUERY, PAGE_SIZE, SearchPage
from src.france_travail.errors import ApiUnavailableError

log = logging.getLogger(__name__)

# Une tranche qui échoue (API indisponible après toutes les reprises, réponse
# 4xx inattendue) est notée et le balayage continue : perdre une tranche ne
# doit pas faire perdre les centaines d'autres. Une erreur d'authentification
# (TokenRefusedError), elle, n'est pas dans cette liste et arrête tout.
SLICE_ERRORS = (ApiUnavailableError, requests.RequestException)


class OfferSearch(Protocol):
    def search(self, filters: dict[str, str], first: int, last: int) -> SearchPage: ...


@dataclass
class ScanProgress:
    """Ce que le parcours a fait, pour le journal du balayage."""

    slices_fetched: int = 0
    offers_read: int = 0
    failed_slices: list[dict] = field(default_factory=list)
    truncated_slices: list[dict] = field(default_factory=list)


def scan_slices(
    client: OfferSearch,
    roots: list[Slice],
    departements: list[str],
    on_offers: Callable[[list[dict]], None],
) -> ScanProgress:
    """Lit toutes les offres des tranches `roots`, en redécoupant celles qui débordent."""
    progress = ScanProgress()
    pending = list(reversed(roots))
    while pending:
        slice_ = pending.pop()
        try:
            children = _process_slice(client, slice_, departements, on_offers, progress)
        except SLICE_ERRORS as error:
            log.warning("tranche %s en échec : %s", slice_.filters(), error)
            progress.failed_slices.append({"filters": slice_.filters(), "error": str(error)})
            continue
        pending.extend(reversed(children))
    return progress


def _process_slice(
    client: OfferSearch,
    slice_: Slice,
    departements: list[str],
    on_offers: Callable[[list[dict]], None],
    progress: ScanProgress,
) -> tuple[Slice, ...]:
    """Lit une tranche, ou renvoie les tranches plus petites qui la remplacent."""
    filters = slice_.filters()
    first_page = client.search(filters, 0, PAGE_SIZE - 1)
    decision = decide(slice_, first_page.total, MAX_RESULTS_PER_QUERY, departements)
    if decision.action is Action.SPLIT:
        return decision.children
    if decision.action is Action.FETCH_TRUNCATED:
        log.warning("tranche %s tronquée : %d offres, %d lisibles", filters, first_page.total, MAX_RESULTS_PER_QUERY)
        progress.truncated_slices.append({"filters": filters, "total": first_page.total})
    _read_pages(client, filters, first_page, on_offers, progress)
    progress.slices_fetched += 1
    return ()


def _read_pages(
    client: OfferSearch,
    filters: dict[str, str],
    first_page: SearchPage,
    on_offers: Callable[[list[dict]], None],
    progress: ScanProgress,
) -> None:
    """La première page est déjà lue ; demande les suivantes."""
    pages = [first_page.offers]
    for first, last in page_ranges(first_page.total, PAGE_SIZE, MAX_RESULTS_PER_QUERY)[1:]:
        pages.append(client.search(filters, first, last).offers)
    # On n'écrit qu'une fois la tranche lue en entier : une tranche en échec au
    # milieu de sa pagination ne laisse pas de lecture partielle non signalée.
    for offers in pages:
        if offers:
            on_offers(offers)
            progress.offers_read += len(offers)
