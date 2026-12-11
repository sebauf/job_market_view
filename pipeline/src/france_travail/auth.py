"""Jeton OAuth2 *client credentials* de francetravail.io.

Le jeton vit environ 25 minutes (`expires_in` de la réponse) alors qu'un
balayage complet en dure plusieurs dizaines : il est renouvelé un peu avant
son expiration, et immédiatement si l'API répond 401.
"""
import time
from collections.abc import Callable

import requests

from src.config import FranceTravailCredentials
from src.france_travail.errors import TokenRefusedError

TOKEN_URL = "https://entreprise.francetravail.fr/connexion/oauth2/access_token"
REALM = "/partenaire"
# `api_offresdemploiv2` + `o2dsoffre` : les deux scopes exigés par la
# recherche d'offres (documentation francetravail.io de l'API v2).
OFFERS_SCOPE = "api_offresdemploiv2 o2dsoffre"
# `api_rome-metiersv1` + `nomenclatureRome` : les deux scopes exigés par l'API
# ROME 4.0 Métiers. L'application francetravail.io doit y être abonnée, sinon
# le jeton est refusé (TokenRefusedError).
ROME_SCOPE = "api_rome-metiersv1 nomenclatureRome"
# `api_stats-offres-demandes-emploiv1` + `offresetdemandesemploi` : API
# « Marché du travail » (vérifié sur l'API, décembre 2026 ; même règle
# d'abonnement que ci-dessus).
MARKET_SCOPE = "api_stats-offres-demandes-emploiv1 offresetdemandesemploi"
# `api_labonneboitev2` + `search` + `office` : les trois scopes « Obligatoire »
# du schéma de sécurité de l'API La Bonne Boite v2 (spécification OpenAPI
# 2.27.3, panneau « Security »).
HIRING_COMPANIES_SCOPE = "api_labonneboitev2 search office"
# `api_stats-perspectives-retour-emploiv1` + `retouremploi` : API « Accès à
# l'emploi des demandeurs d'emploi » (spécification OpenAPI 1.1, `security`).
JOB_ACCESS_SCOPE = "api_stats-perspectives-retour-emploiv1 retouremploi"
# Marge avant expiration : un jeton qui expire entre l'envoi et la réception
# d'un appel coûterait un 401 et une reprise.
TOKEN_REFRESH_MARGIN_SECONDS = 60
TOKEN_TIMEOUT_SECONDS = 30


class TokenProvider:
    """Fournit un jeton valide, en le redemandant quand il approche de sa fin."""

    def __init__(
        self,
        session: requests.Session,
        credentials: FranceTravailCredentials,
        scope: str = OFFERS_SCOPE,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._session = session
        self._credentials = credentials
        self._scope = scope
        self._clock = clock
        self._token: str | None = None
        self._expires_at = 0.0

    def token(self) -> str:
        if self._token is None or self._clock() >= self._expires_at:
            self._fetch()
        return self._token

    def invalidate(self) -> None:
        """À appeler sur un 401 : le prochain `token()` en redemande un."""
        self._token = None

    def _fetch(self) -> None:
        response = self._session.post(
            TOKEN_URL,
            params={"realm": REALM},
            data={
                "grant_type": "client_credentials",
                "client_id": self._credentials.client_id,
                "client_secret": self._credentials.client_secret,
                "scope": self._scope,
            },
            timeout=TOKEN_TIMEOUT_SECONDS,
        )
        if response.status_code != 200:
            raise TokenRefusedError(
                f"jeton refusé par France Travail (HTTP {response.status_code}) : "
                "vérifier FT_CLIENT_ID, FT_CLIENT_SECRET et les abonnements de l'application"
            )
        body = response.json()
        self._token = body["access_token"]
        self._expires_at = self._clock() + body["expires_in"] - TOKEN_REFRESH_MARGIN_SECONDS
