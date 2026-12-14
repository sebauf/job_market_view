/**
 * Noms des régions par code INSEE, tels que les écrit le pipeline dans
 * `normalized.location.regionName`.
 *
 * Propriétaire : `pipeline/src/refine/regions.py` (`REGION_NAMES`, Code
 * officiel géographique, découpage de 2016). Recopie figée ici pour que la
 * recherche en langage naturel puisse proposer la liste au modèle sans lire
 * la base ; le découpage ne change qu'à une réforme territoriale. À tenir
 * égale à la table du pipeline (`region-names.spec.ts` la relit).
 */
export const REGION_NAMES: Readonly<Record<string, string>> = Object.freeze({
  '01': 'Guadeloupe',
  '02': 'Martinique',
  '03': 'Guyane',
  '04': 'La Réunion',
  '06': 'Mayotte',
  '11': 'Île-de-France',
  '24': 'Centre-Val de Loire',
  '27': 'Bourgogne-Franche-Comté',
  '28': 'Normandie',
  '32': 'Hauts-de-France',
  '44': 'Grand Est',
  '52': 'Pays de la Loire',
  '53': 'Bretagne',
  '75': 'Nouvelle-Aquitaine',
  '76': 'Occitanie',
  '84': 'Auvergne-Rhône-Alpes',
  '93': "Provence-Alpes-Côte d'Azur",
  '94': 'Corse',
});
