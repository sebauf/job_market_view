"""Sources des offres de `offers`, et filtre des offres France Travail.

Toutes les sources écrivent dans la même collection `offers`, au format des
offres de l'API France Travail (`payload`), pour que la normalisation, la
recherche et l'écran d'une offre les traitent sans distinction. Le champ
`source` dit d'où vient chaque offre.

**Les statistiques restent calculées sur France Travail seul**
(`FRANCE_TRAVAIL_ONLY`) : c'est la seule source balayée en entier chaque
jour. Adzuna n'est lu qu'en partie (quota quotidien de l'API) et Choisir le
service public une fois par semaine ; les mêler aux effectifs ferait bouger
les séries au gré des quotas, et une même offre reprise par plusieurs sites
y compterait deux fois.
"""

FRANCE_TRAVAIL = "france_travail"
ADZUNA = "adzuna"
PUBLIC_SERVICE = "choisir_le_service_public"

PARTNER_SOURCES = (ADZUNA, PUBLIC_SERVICE)

# Les offres écrites avant l'ajout des autres sources n'ont pas de champ
# `source` : `None` les désigne (l'égalité à `null` retient aussi un champ
# absent). Le backend applique le même filtre (`FRANCE_TRAVAIL_ONLY` de
# backend/src/modules/market/infrastructure/market.stages.ts).
FRANCE_TRAVAIL_ONLY = {"source": {"$in": [FRANCE_TRAVAIL, None]}}
PARTNERS_ONLY = {"source": {"$in": list(PARTNER_SOURCES)}}
