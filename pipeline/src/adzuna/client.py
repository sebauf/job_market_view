"""Client de l'API de recherche d'Adzuna, pour la France.

    GET https://api.adzuna.com/v1/api/jobs/fr/search/{page}
        ?app_id=…&app_key=…&results_per_page=50&sort_by=date&max_days_old=2

Seul module qui parle HTTP à Adzuna. Conditions d'utilisation
(https://developer.adzuna.com/docs/terms_of_service, relues en décembre
2026) : clé gratuite, usage personnel ou publication des annonces avec la
mention « Adzuna » liée au site ; quotas affichés dans le compte, non publiés
(autour de 25 appels par minute et 250 par jour d'après des clients tiers).

Les identifiants voyagent dans l'URL : aucun message d'erreur, aucun log ne
contient l'URL d'un appel (`requests` la met dans ses exceptions, d'où la
traduction en `AdzunaUnavailableError` sans elle).
"""
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass

import requests

from src.config import AdzunaCredentials
from src.france_travail.rate_limiter import RateLimiter

log = logging.getLogger(__name__)

API_BASE_URL = "https://api.adzuna.com/v1/api/jobs/fr/search"
# Maximum accepté par l'API pour `results_per_page`.
RESULTS_PER_PAGE = 50
# 25 appels par minute relevés sur les comptes gratuits ; 20 garde une marge
# de 20 % comme pour les API France Travail.
MAX_CALLS_PER_SECOND = 20 / 60
REQUEST_TIMEOUT_SECONDS = 60
MAX_ATTEMPTS = 4
BACKOFF_BASE_SECONDS = 5
RETRYABLE_STATUSES = frozenset({429, 500, 502, 503, 504})


class AdzunaUnavailableError(Exception):
    """L'API a échoué à chaque tentative, ou refusé la clé. Le message ne contient jamais l'URL."""


@dataclass(frozen=True)
class AdzunaPage:
    results: list[dict]
    # Annonces qui répondent à la recherche, toutes pages confondues.
    count: int


class AdzunaClient:
    def __init__(
        self,
        session: requests.Session,
        credentials: AdzunaCredentials,
        rate_limiter: RateLimiter,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._session = session
        self._credentials = credentials
        self._rate_limiter = rate_limiter
        self._sleep = sleep
        self.calls = 0

    def newest(self, page: int, max_days_old: int) -> AdzunaPage:
        """Page `page` (à partir de 1) des annonces de moins de `max_days_old` jours, les plus récentes d'abord."""
        params = {
            "app_id": self._credentials.app_id,
            "app_key": self._credentials.app_key,
            "results_per_page": str(RESULTS_PER_PAGE),
            "sort_by": "date",
            "max_days_old": str(max_days_old),
            "content-type": "application/json",
        }
        body = self._get(f"{API_BASE_URL}/{page}", params)
        results = body.get("results") or []
        count = body.get("count")
        return AdzunaPage(results=results, count=count if isinstance(count, int) else len(results))

    def _get(self, url: str, params: dict[str, str]) -> dict:
        last_problem = "aucune réponse"
        for attempt in range(1, MAX_ATTEMPTS + 1):
            self._rate_limiter.wait()
            self.calls += 1
            try:
                response = self._session.get(url, params=params, timeout=REQUEST_TIMEOUT_SECONDS)
            except (requests.ConnectionError, requests.Timeout) as error:
                last_problem = type(error).__name__
                self._sleep(float(BACKOFF_BASE_SECONDS * attempt))
                continue
            last_problem = f"HTTP {response.status_code}"
            if response.status_code in RETRYABLE_STATUSES:
                log.warning("Adzuna : %s, nouvel essai", last_problem)
                self._sleep(float(BACKOFF_BASE_SECONDS * attempt))
                continue
            if response.status_code != 200:
                # 401/403 : clé refusée ou quota épuisé ; inutile d'insister.
                raise AdzunaUnavailableError(f"Adzuna : {last_problem}")
            return response.json()
        raise AdzunaUnavailableError(f"Adzuna : échec après {MAX_ATTEMPTS} tentatives ({last_problem})")


def build_adzuna_client(credentials: AdzunaCredentials) -> AdzunaClient:
    """Le client de production, assemblé à un seul endroit."""
    return AdzunaClient(requests.Session(), credentials, RateLimiter(MAX_CALLS_PER_SECOND))
