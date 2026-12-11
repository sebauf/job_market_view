"""Client des API francetravail.io : Offres d'emploi v2, ROME 4.0 Métiers, Marché du travail, La Bonne Boite,
Accès à l'emploi.

Seul module qui parle HTTP aux API : le reste du pipeline reçoit un
`FranceTravailClient` (ou un double de test) et ne voit que des dictionnaires
d'offres, des totaux et des listes du référentiel. Les deux API partagent le
jeton OAuth2, les reprises et le limiteur ; seuls l'URL de base, le scope et
le débit changent (`build_client`, `build_rome_client`, `build_market_client`,
`build_hiring_companies_client`, `build_job_access_client`).
"""
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass

import requests

from src.config import FranceTravailCredentials
from src.france_travail.auth import HIRING_COMPANIES_SCOPE, JOB_ACCESS_SCOPE, MARKET_SCOPE, ROME_SCOPE, TokenProvider
from src.france_travail.content_range import parse_total
from src.france_travail.errors import ApiUnavailableError
from src.france_travail.rate_limiter import RateLimiter

log = logging.getLogger(__name__)

API_BASE_URL = "https://api.francetravail.io/partenaire/offresdemploi/v2"
# API « ROME 4.0 - Métiers » : arborescence grands domaines > domaines
# professionnels > métiers (fiches ROME).
ROME_API_BASE_URL = "https://api.francetravail.io/partenaire/rome-metiers/v1/metiers"
# API « Marché du travail » : statistiques trimestrielles d'offres, de
# demandeurs et d'embauches par territoire et par métier (indicateurs en POST).
MARKET_API_BASE_URL = "https://api.francetravail.io/partenaire/stats-offres-demandes-emploi/v1"
# API « La Bonne Boite » v2 : entreprises à fort potentiel d'embauche dans les
# 6 mois, par métier et par lieu.
HIRING_COMPANIES_API_BASE_URL = "https://api.francetravail.io/partenaire/labonneboite/v2"
# API « Accès à l'emploi des demandeurs d'emploi » : sans `/v1` final, à
# l'inverse de Marché du travail ; les chemins commencent par `/v1/`.
JOB_ACCESS_API_BASE_URL = "https://api.francetravail.io/partenaire/stats-perspectives-retour-emploi"

# Pagination imposée par l'API : 150 offres par appel, index de début ≤ 1 000
# et de fin ≤ 1 149. Une recherche ne rend donc jamais plus de 1 150 offres,
# quel que soit son total : au-delà, il faut redécouper (cf. collect/slicing).
PAGE_SIZE = 150
MAX_LAST_INDEX = 1149
MAX_RESULTS_PER_QUERY = MAX_LAST_INDEX + 1

# 10 appels/s annoncés ; 8 laisse une marge pour l'horloge du serveur et les
# autres clients de la même application.
MAX_CALLS_PER_SECOND = 8
# 1 appel/s annoncé pour l'API ROME ; 0,8 garde la même marge de 20 %.
ROME_MAX_CALLS_PER_SECOND = 0.8
# 2 appels/s annoncés pour La Bonne Boite (abonnement de l'application) ; 1,6
# garde la même marge de 20 %.
HIRING_COMPANIES_MAX_CALLS_PER_SECOND = 1.6
REQUEST_TIMEOUT_SECONDS = 60
MAX_ATTEMPTS = 5
# Attente avant reprise sans `Retry-After` : 2, 4, 8, 16 s.
BACKOFF_BASE_SECONDS = 2
RETRYABLE_STATUSES = frozenset({429, 500, 502, 503, 504})


@dataclass(frozen=True)
class SearchPage:
    """Une page de résultats et le total des offres qui répondent aux filtres."""

    offers: list[dict]
    total: int


class FranceTravailClient:
    def __init__(
        self,
        session: requests.Session,
        tokens: TokenProvider,
        rate_limiter: RateLimiter,
        sleep: Callable[[float], None] = time.sleep,
        base_url: str = API_BASE_URL,
    ) -> None:
        self._session = session
        self._base_url = base_url
        self._tokens = tokens
        self._rate_limiter = rate_limiter
        self._sleep = sleep
        self.calls = 0

    def search(self, filters: dict[str, str], first: int, last: int) -> SearchPage:
        """Offres d'index `first` à `last` (inclus) parmi celles qui répondent aux filtres."""
        params = {**filters, "range": f"{first}-{last}"}
        response = self._get("/offres/search", params)
        if response.status_code == 204:
            return SearchPage(offers=[], total=0)
        offers = response.json().get("resultats", [])
        total = parse_total(response.headers.get("Content-Range"))
        return SearchPage(offers=offers, total=total if total is not None else len(offers))

    def count(self, filters: dict[str, str]) -> int:
        """Total des offres qui répondent aux filtres, au prix d'un appel."""
        return self.search(filters, 0, 0).total

    def departements(self) -> list[str]:
        """Codes des départements du référentiel (métropole et outre-mer)."""
        response = self._get("/referentiel/departements", {})
        return [entry["code"] for entry in response.json()]

    def get_json(self, path: str, params: dict[str, str]):
        """Corps JSON d'un GET sur `path`, avec reprises ; `None` sur un 204."""
        response = self._get(path, params)
        return None if response.status_code == 204 else response.json()

    def post_json(self, path: str, body: dict):
        """Corps JSON d'un POST de `body` sur `path`, avec reprises ; `None` sur un 204."""
        response = self._request(path, lambda: self._send_post(path, body))
        return None if response.status_code == 204 else response.json()

    def _get(self, path: str, params: dict[str, str]) -> requests.Response:
        return self._request(path, lambda: self._send(path, params))

    def _request(self, path: str, send: Callable[[], requests.Response]) -> requests.Response:
        last_problem = "aucune réponse"
        for attempt in range(1, MAX_ATTEMPTS + 1):
            try:
                response = send()
            except (requests.ConnectionError, requests.Timeout) as error:
                last_problem = type(error).__name__
                self._sleep(float(BACKOFF_BASE_SECONDS ** attempt))
                continue
            last_problem = f"HTTP {response.status_code}"
            if response.status_code == 401:
                # Jeton expiré plus tôt que prévu ou révoqué : on en redemande un.
                self._tokens.invalidate()
                continue
            if response.status_code in RETRYABLE_STATUSES:
                delay = _retry_delay_seconds(response, attempt)
                log.warning("%s sur %s, nouvel essai dans %.0f s", last_problem, path, delay)
                self._sleep(delay)
                continue
            response.raise_for_status()
            return response
        raise ApiUnavailableError(f"{path} : échec après {MAX_ATTEMPTS} tentatives ({last_problem})")

    def _send(self, path: str, params: dict[str, str]) -> requests.Response:
        self._rate_limiter.wait()
        self.calls += 1
        return self._session.get(
            self._base_url + path,
            params=params,
            headers=self._headers(),
            timeout=REQUEST_TIMEOUT_SECONDS,
        )

    def _send_post(self, path: str, body: dict) -> requests.Response:
        self._rate_limiter.wait()
        self.calls += 1
        return self._session.post(self._base_url + path, json=body, headers=self._headers(), timeout=REQUEST_TIMEOUT_SECONDS)

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._tokens.token()}", "Accept": "application/json"}


def _retry_delay_seconds(response: requests.Response, attempt: int) -> float:
    """`Retry-After` s'il est donné en secondes, sinon une attente exponentielle."""
    retry_after = response.headers.get("Retry-After", "")
    if retry_after.isdigit():
        return float(retry_after)
    return float(BACKOFF_BASE_SECONDS ** attempt)


def build_client(credentials: FranceTravailCredentials) -> FranceTravailClient:
    """Le client de production, assemblé à un seul endroit."""
    session = requests.Session()
    return FranceTravailClient(
        session=session,
        tokens=TokenProvider(session, credentials),
        rate_limiter=RateLimiter(MAX_CALLS_PER_SECOND),
    )


def build_rome_client(credentials: FranceTravailCredentials) -> FranceTravailClient:
    """Client de l'API ROME 4.0 Métiers : son propre jeton (autre scope) et son propre débit."""
    session = requests.Session()
    return FranceTravailClient(
        session=session,
        tokens=TokenProvider(session, credentials, scope=ROME_SCOPE),
        rate_limiter=RateLimiter(ROME_MAX_CALLS_PER_SECOND),
        base_url=ROME_API_BASE_URL,
    )


def build_market_client(credentials: FranceTravailCredentials) -> FranceTravailClient:
    """Client de l'API Marché du travail : son propre jeton (autre scope), 10 appels/s annoncés comme les offres."""
    session = requests.Session()
    return FranceTravailClient(
        session=session,
        tokens=TokenProvider(session, credentials, scope=MARKET_SCOPE),
        rate_limiter=RateLimiter(MAX_CALLS_PER_SECOND),
        base_url=MARKET_API_BASE_URL,
    )


def build_hiring_companies_client(credentials: FranceTravailCredentials) -> FranceTravailClient:
    """Client de l'API La Bonne Boite v2 : son propre jeton (autre scope) et son propre débit."""
    session = requests.Session()
    return FranceTravailClient(
        session=session,
        tokens=TokenProvider(session, credentials, scope=HIRING_COMPANIES_SCOPE),
        rate_limiter=RateLimiter(HIRING_COMPANIES_MAX_CALLS_PER_SECOND),
        base_url=HIRING_COMPANIES_API_BASE_URL,
    )


def build_job_access_client(credentials: FranceTravailCredentials) -> FranceTravailClient:
    """Client de l'API Accès à l'emploi : son propre jeton (autre scope), 10 appels/s annoncés."""
    session = requests.Session()
    return FranceTravailClient(
        session=session,
        tokens=TokenProvider(session, credentials, scope=JOB_ACCESS_SCOPE),
        rate_limiter=RateLimiter(MAX_CALLS_PER_SECOND),
        base_url=JOB_ACCESS_API_BASE_URL,
    )
