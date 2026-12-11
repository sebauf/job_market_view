import pytest
import requests

from src.config import FranceTravailCredentials
from src.france_travail.auth import TokenProvider
from src.france_travail.client import MAX_ATTEMPTS, FranceTravailClient
from src.france_travail.errors import ApiUnavailableError, TokenRefusedError
from src.france_travail.rate_limiter import RateLimiter

CREDENTIALS = FranceTravailCredentials("mon-id", "mon-secret-tres-secret")


class FakeResponse:
    def __init__(self, status_code=200, body=None, headers=None):
        self.status_code = status_code
        self._body = body
        self.headers = headers or {}

    def json(self):
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"HTTP {self.status_code}")


class FakeSession:
    """Rejoue des réponses dans l'ordre et garde les requêtes reçues."""

    def __init__(self, get_responses=(), post_responses=()):
        self.get_responses = list(get_responses)
        self.post_responses = list(post_responses) or [token_response("T1"), token_response("T2")]
        self.gets = []
        self.posts = []

    def get(self, url, params, headers, timeout):
        self.gets.append({"url": url, "params": params, "headers": headers})
        response = self.get_responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response

    def post(self, url, params=None, data=None, timeout=None, json=None, headers=None):
        if json is not None:  # appel d'API en POST (pas une demande de jeton) : rejoue la file des réponses d'API
            self.gets.append({"url": url, "json": json, "headers": headers})
            response = self.get_responses.pop(0)
            if isinstance(response, Exception):
                raise response
            return response
        self.posts.append({"url": url, "params": params, "data": data})
        return self.post_responses.pop(0)


def token_response(token, expires_in=1499):
    return FakeResponse(200, {"access_token": token, "expires_in": expires_in})


def make_client(session, sleeps=None):
    sleeps = sleeps if sleeps is not None else []
    tokens = TokenProvider(session, CREDENTIALS, clock=lambda: 0.0)
    limiter = RateLimiter(1000, clock=lambda: 0.0, sleep=lambda s: None)
    return FranceTravailClient(session, tokens, limiter, sleep=sleeps.append)


class TestRecherche:
    def test_lit_les_offres_et_le_total_de_l_en_tete(self):
        session = FakeSession([FakeResponse(206, {"resultats": [{"id": "A"}]}, {"Content-Range": "offres 0-149/4321"})])
        page = make_client(session).search({"departement": "75"}, 0, 149)
        assert (page.offers, page.total) == ([{"id": "A"}], 4321)
        sent = session.gets[0]
        assert sent["params"] == {"departement": "75", "range": "0-149"}
        assert sent["headers"]["Authorization"] == "Bearer T1"

    def test_204_signifie_aucune_offre(self):
        page = make_client(FakeSession([FakeResponse(204)])).search({}, 0, 149)
        assert (page.offers, page.total) == ([], 0)

    def test_401_redemande_un_jeton_puis_reessaie(self):
        session = FakeSession([FakeResponse(401), FakeResponse(200, {"resultats": []}, {"Content-Range": "offres 0-0/0"})])
        make_client(session).search({}, 0, 0)
        assert len(session.posts) == 2
        assert session.gets[1]["headers"]["Authorization"] == "Bearer T2"

    def test_429_attend_le_delai_demande(self):
        sleeps = []
        session = FakeSession([FakeResponse(429, headers={"Retry-After": "3"}), FakeResponse(204)])
        make_client(session, sleeps).search({}, 0, 0)
        assert sleeps == [3.0]

    def test_coupure_reseau_reessayee(self):
        session = FakeSession([requests.ConnectionError("coupure"), FakeResponse(204)])
        assert make_client(session).search({}, 0, 0).total == 0

    def test_echec_apres_toutes_les_tentatives(self):
        session = FakeSession([FakeResponse(503)] * MAX_ATTEMPTS)
        with pytest.raises(ApiUnavailableError, match="HTTP 503"):
            make_client(session).search({}, 0, 0)

    def test_400_inattendu_leve_une_erreur_http(self):
        with pytest.raises(requests.HTTPError):
            make_client(FakeSession([FakeResponse(400)])).search({}, 0, 0)


class TestJeton:
    def test_demande_avec_realm_partenaire_et_scopes_offres(self):
        session = FakeSession([FakeResponse(204)])
        make_client(session).search({}, 0, 0)
        post = session.posts[0]
        assert post["params"] == {"realm": "/partenaire"}
        assert post["data"]["grant_type"] == "client_credentials"
        assert post["data"]["scope"] == "api_offresdemploiv2 o2dsoffre"

    def test_jeton_reutilise_tant_qu_il_est_valide_puis_renouvele(self):
        now = [0.0]
        session = FakeSession(post_responses=[token_response("T1", 1499), token_response("T2", 1499)])
        tokens = TokenProvider(session, CREDENTIALS, clock=lambda: now[0])
        assert tokens.token() == "T1"
        now[0] = 1000
        assert tokens.token() == "T1"
        now[0] = 1450  # moins d'une minute avant l'expiration
        assert tokens.token() == "T2"

    def test_refus_sans_jamais_reveler_le_secret(self):
        session = FakeSession(post_responses=[FakeResponse(401)])
        with pytest.raises(TokenRefusedError) as error:
            TokenProvider(session, CREDENTIALS).token()
        assert "secret-tres-secret" not in str(error.value)
        assert "secret-tres-secret" not in repr(CREDENTIALS)


class TestLimiteurDeDebit:
    def test_espace_les_appels(self):
        now = [0.0]
        sleeps = []

        def sleep(seconds):
            sleeps.append(seconds)
            now[0] += seconds

        limiter = RateLimiter(8, clock=lambda: now[0], sleep=sleep)
        for _ in range(3):
            limiter.wait()
        assert sleeps == [pytest.approx(0.125), pytest.approx(0.125)]


class TestApiRome:
    def test_get_json_sur_l_url_de_base_donnee(self):
        from src.france_travail.client import ROME_API_BASE_URL

        session = FakeSession([FakeResponse(200, [{"code": "K23"}])])
        tokens = TokenProvider(session, CREDENTIALS, clock=lambda: 0.0)
        limiter = RateLimiter(1000, clock=lambda: 0.0, sleep=lambda s: None)
        client = FranceTravailClient(session, tokens, limiter, base_url=ROME_API_BASE_URL)
        assert client.get_json("/domaine-professionnel", {"champs": "code"}) == [{"code": "K23"}]
        assert session.gets[0]["url"] == ROME_API_BASE_URL + "/domaine-professionnel"

    def test_le_client_rome_demande_son_propre_scope(self):
        from src.france_travail.auth import ROME_SCOPE
        from src.france_travail.client import build_rome_client

        client = build_rome_client(CREDENTIALS)
        assert client._tokens._scope == ROME_SCOPE


class TestApiMarcheDuTravail:
    def test_post_json_envoie_le_corps_avec_le_jeton_et_reprend_sur_429(self):
        from src.france_travail.client import MARKET_API_BASE_URL

        sleeps = []
        session = FakeSession([FakeResponse(429), FakeResponse(200, {"codeIndicateur": "OFF_1"})])
        tokens = TokenProvider(session, CREDENTIALS, clock=lambda: 0.0)
        limiter = RateLimiter(1000, clock=lambda: 0.0, sleep=lambda s: None)
        client = FranceTravailClient(session, tokens, limiter, sleep=sleeps.append, base_url=MARKET_API_BASE_URL)
        body = {"codeTerritoire": "75"}
        assert client.post_json("/indicateur/stat-offres", body) == {"codeIndicateur": "OFF_1"}
        assert session.gets[1]["url"] == MARKET_API_BASE_URL + "/indicateur/stat-offres"
        assert session.gets[1]["json"] == body
        assert session.gets[1]["headers"]["Authorization"] == "Bearer T1"
        assert len(sleeps) == 1

    def test_le_client_marche_du_travail_demande_son_propre_scope(self):
        from src.france_travail.auth import MARKET_SCOPE
        from src.france_travail.client import build_market_client

        client = build_market_client(CREDENTIALS)
        assert client._tokens._scope == MARKET_SCOPE == "api_stats-offres-demandes-emploiv1 offresetdemandesemploi"

    def test_le_client_la_bonne_boite_demande_ses_trois_scopes_et_son_url(self):
        from src.france_travail.auth import HIRING_COMPANIES_SCOPE
        from src.france_travail.client import HIRING_COMPANIES_API_BASE_URL, build_hiring_companies_client

        client = build_hiring_companies_client(CREDENTIALS)
        assert client._tokens._scope == HIRING_COMPANIES_SCOPE == "api_labonneboitev2 search office"
        assert client._base_url == HIRING_COMPANIES_API_BASE_URL

    def test_le_client_acces_a_l_emploi_demande_son_scope_et_son_url(self):
        from src.france_travail.auth import JOB_ACCESS_SCOPE
        from src.france_travail.client import JOB_ACCESS_API_BASE_URL, build_job_access_client

        client = build_job_access_client(CREDENTIALS)
        assert client._tokens._scope == JOB_ACCESS_SCOPE == "api_stats-perspectives-retour-emploiv1 retouremploi"
        assert client._base_url == JOB_ACCESS_API_BASE_URL
