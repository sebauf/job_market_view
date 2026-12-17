"""Configuration du pipeline, lue dans l'environnement (ou `pipeline/.env`).

Tout est lu à l'appel, pas à l'import : un module peut importer `src.config`
sans exiger de base ni d'identifiants, ce que font les tests.
"""
import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

# Base dédiée du projet, dans l'instance MongoDB partagée avec item_scrapper.
DB_NAME = "job_market"


def mongodb_uri() -> str:
    """Lève une KeyError nommant la variable si elle manque."""
    return os.environ["MONGODB_URI"]


@dataclass(frozen=True)
class FranceTravailCredentials:
    """Identifiants de l'application francetravail.io.

    `__repr__` masque le secret : un log ou une trace d'exception qui afficherait
    l'objet ne doit jamais le révéler (dépôt public, logs Airflow lisibles).
    """

    client_id: str
    client_secret: str

    def __repr__(self) -> str:
        return f"FranceTravailCredentials(client_id={self.client_id!r}, client_secret=<masqué>)"


def france_travail_credentials() -> FranceTravailCredentials:
    """Lève une KeyError nommant la variable si elle manque."""
    return FranceTravailCredentials(
        client_id=os.environ["FT_CLIENT_ID"],
        client_secret=os.environ["FT_CLIENT_SECRET"],
    )


@dataclass(frozen=True)
class AdzunaCredentials:
    """Identifiants de l'API Adzuna (developer.adzuna.com), passés en paramètres d'URL.

    Même règle que pour France Travail : `__repr__` masque la clé.
    """

    app_id: str
    app_key: str

    def __repr__(self) -> str:
        return f"AdzunaCredentials(app_id={self.app_id!r}, app_key=<masqué>)"


def adzuna_credentials() -> AdzunaCredentials | None:
    """`None` tant que `ADZUNA_APP_ID` et `ADZUNA_APP_KEY` ne sont pas renseignés.

    Adzuna est facultatif : sans clé, sa collecte ne fait rien et le reste du
    pipeline tourne comme avant.
    """
    app_id = os.environ.get("ADZUNA_APP_ID", "").strip()
    app_key = os.environ.get("ADZUNA_APP_KEY", "").strip()
    return AdzunaCredentials(app_id, app_key) if app_id and app_key else None
