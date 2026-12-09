"""Limiteur de débit côté client.

L'API Offres d'emploi annonce 10 appels par seconde ; au-delà, elle répond 429
et un balayage de plusieurs milliers d'appels perdrait son temps en reprises.
"""
import time
from collections.abc import Callable


class RateLimiter:
    """Espace les appels d'au moins `1 / calls_per_second` secondes."""

    def __init__(
        self,
        calls_per_second: float,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._min_interval_seconds = 1.0 / calls_per_second
        self._clock = clock
        self._sleep = sleep
        self._last_call: float | None = None

    def wait(self) -> None:
        """Attend juste ce qu'il faut avant l'appel suivant, puis le compte."""
        now = self._clock()
        if self._last_call is not None:
            remaining = self._last_call + self._min_interval_seconds - now
            if remaining > 0:
                self._sleep(remaining)
                now += remaining
        self._last_call = now
