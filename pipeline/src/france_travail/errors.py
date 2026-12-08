"""Erreurs prévues du client France Travail.

Aucun message ne contient d'identifiant, de secret ni de jeton : ils finissent
dans les logs Airflow.
"""


class FranceTravailError(Exception):
    """Racine des erreurs du client."""


class TokenRefusedError(FranceTravailError):
    """Le serveur d'authentification refuse les identifiants ou le scope.

    Inutile de réessayer : tout le balayage s'arrête.
    """


class ApiUnavailableError(FranceTravailError):
    """L'API a échoué à chaque tentative (429, 5xx, réseau) pour un appel."""
