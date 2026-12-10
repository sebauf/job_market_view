"""Fixtures communes aux tests du pipeline.

Aucun test n'ouvre de vraie connexion ni n'appelle l'API : la base est un
mongomock et l'API un faux client en mémoire (`FakeOfferApi`).
"""
from datetime import datetime, timedelta

import mongomock
import pytest

from src.france_travail.client import MAX_LAST_INDEX, SearchPage

API_DATE_FORMAT = "%Y-%m-%dT%H:%M:%SZ"


@pytest.fixture
def created_collection_options(monkeypatch) -> dict[str, dict]:
    """Options passées à `create_collection`, par nom de collection.

    mongomock refuse toute option de création (`NotImplementedError`), dont
    `storageEngine` : on l'accepte ici sans l'appliquer et on la garde pour
    que les tests vérifient ce que le pipeline demande au serveur.
    """
    options: dict[str, dict] = {}
    original = mongomock.database.Database.create_collection

    def create_collection(self, name, **kwargs):
        collection = original(self, name)  # lève CollectionInvalid si elle existe, comme pymongo
        options[name] = kwargs
        return collection

    monkeypatch.setattr(mongomock.database.Database, "create_collection", create_collection)
    return options


@pytest.fixture
def db(created_collection_options):
    """Base mongomock vide, remplacée à chaque test."""
    return mongomock.MongoClient()["job_market"]


@pytest.fixture
def now():
    return datetime(2026, 12, 9, 2, 0, 0)


def make_offer(offer_id: str, created: datetime, departement: str | None = "75", **extra) -> dict:
    """Une offre au format de l'API (champs utiles aux tests seulement)."""
    offer = {
        "id": offer_id,
        "intitule": f"Offre {offer_id}",
        "dateCreation": created.strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "dateActualisation": created.strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "romeCode": "M1805",
        "lieuTravail": {"libelle": f"{departement} - Ville", "commune": None},
        "_departement": departement,
    }
    offer.update(extra)
    return offer


class FakeOfferApi:
    """Faux client qui applique les règles de l'API à une liste d'offres en mémoire.

    Filtres de date inclusifs aux deux bornes, filtre de département, plafond
    de pagination (dernier index ≤ 1 149) et total réel comme le ferait
    l'en-tête `Content-Range`.
    """

    def __init__(self, offers: list[dict], departements: list[str] | None = None, failing: set[str] | None = None):
        self.offers = offers
        self._departements = departements or ["75", "13"]
        self._failing = failing or set()
        self.calls = 0

    def search(self, filters: dict[str, str], first: int, last: int) -> SearchPage:
        self.calls += 1
        if filters.get("minCreationDate") in self._failing:
            from src.france_travail.errors import ApiUnavailableError

            raise ApiUnavailableError("panne simulée")
        if last > MAX_LAST_INDEX:
            raise AssertionError(f"index {last} refusé par l'API")
        matching = [offer for offer in self.offers if self._matches(offer, filters)]
        return SearchPage(offers=[_public(o) for o in matching[first : last + 1]], total=len(matching))

    def count(self, filters: dict[str, str]) -> int:
        return self.search(filters, 0, 0).total

    def departements(self) -> list[str]:
        return list(self._departements)

    @staticmethod
    def _matches(offer: dict, filters: dict[str, str]) -> bool:
        created = offer["dateCreation"][:19] + "Z"
        if "minCreationDate" in filters and created < filters["minCreationDate"]:
            return False
        if "maxCreationDate" in filters and created > filters["maxCreationDate"]:
            return False
        if "departement" in filters and offer["_departement"] != filters["departement"]:
            return False
        return True


def _public(offer: dict) -> dict:
    return {key: value for key, value in offer.items() if not key.startswith("_")}


def offers_spread(count: int, start: datetime, step: timedelta, departement: str = "75", prefix: str = "O") -> list[dict]:
    return [make_offer(f"{prefix}{i:06d}", start + i * step, departement) for i in range(count)]
