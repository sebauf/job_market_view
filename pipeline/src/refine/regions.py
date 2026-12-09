"""Référentiel des départements et régions (codes officiels géographiques INSEE).

Source : Code officiel géographique (COG) de l'INSEE, découpage en vigueur
depuis 2016 (13 régions métropolitaines, 5 régions d'outre-mer, 101
départements). Codes de région INSEE sur deux chiffres, codes de département
sur deux caractères (2A, 2B pour la Corse) ou trois chiffres outre-mer.

Table figée dans le code plutôt qu'appelée à une API : le découpage ne change
qu'à une réforme territoriale, et la normalisation doit tourner sans réseau.
Saint-Pierre-et-Miquelon (975), Saint-Barthélemy (977) et Saint-Martin (978)
sont des collectivités d'outre-mer sans région : leur département est gardé,
leur région reste vide.
"""

REGION_NAMES: dict[str, str] = {
    "01": "Guadeloupe",
    "02": "Martinique",
    "03": "Guyane",
    "04": "La Réunion",
    "06": "Mayotte",
    "11": "Île-de-France",
    "24": "Centre-Val de Loire",
    "27": "Bourgogne-Franche-Comté",
    "28": "Normandie",
    "32": "Hauts-de-France",
    "44": "Grand Est",
    "52": "Pays de la Loire",
    "53": "Bretagne",
    "75": "Nouvelle-Aquitaine",
    "76": "Occitanie",
    "84": "Auvergne-Rhône-Alpes",
    "93": "Provence-Alpes-Côte d'Azur",
    "94": "Corse",
}

_DEPARTEMENTS_BY_REGION: dict[str, tuple[str, ...]] = {
    "01": ("971",),
    "02": ("972",),
    "03": ("973",),
    "04": ("974",),
    "06": ("976",),
    "11": ("75", "77", "78", "91", "92", "93", "94", "95"),
    "24": ("18", "28", "36", "37", "41", "45"),
    "27": ("21", "25", "39", "58", "70", "71", "89", "90"),
    "28": ("14", "27", "50", "61", "76"),
    "32": ("02", "59", "60", "62", "80"),
    "44": ("08", "10", "51", "52", "54", "55", "57", "67", "68", "88"),
    "52": ("44", "49", "53", "72", "85"),
    "53": ("22", "29", "35", "56"),
    "75": ("16", "17", "19", "23", "24", "33", "40", "47", "64", "79", "86", "87"),
    "76": ("09", "11", "12", "30", "31", "32", "34", "46", "48", "65", "66", "81", "82"),
    "84": ("01", "03", "07", "15", "26", "38", "42", "43", "63", "69", "73", "74"),
    "93": ("04", "05", "06", "13", "83", "84"),
    "94": ("2A", "2B"),
}

DEPARTEMENT_REGION: dict[str, str] = {
    departement: region for region, departements in _DEPARTEMENTS_BY_REGION.items() for departement in departements
}

# Collectivités d'outre-mer : un code « département » à trois chiffres, pas de région.
OVERSEAS_COLLECTIVITIES = frozenset({"975", "977", "978"})

# Code « département » 99 de l'INSEE et code postal 99999 de l'API : l'étranger.
FOREIGN_DEPARTEMENT = "99"
