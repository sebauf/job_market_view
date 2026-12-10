/**
 * Politique de **publication** des salaires — seul propriétaire de ces règles.
 *
 * Le salaire comparé est le **brut annuel équivalent temps plein** (35 h)
 * retenu par le pipeline (`normalized.comparableSalary`, cf.
 * pipeline/src/refine/salary_value.py) : le milieu de la fourchette quand le
 * recruteur en donne une. Quelles offres sont écartées (net, hors euros,
 * drapeaux `min_above_max`, `below_minimum_wage`, `implausibly_high`) se
 * décide là-bas, une seule fois ; ici, seulement ce qu'on publie.
 */

/**
 * Effectif minimal d'offres à salaire exploitable pour publier une médiane.
 * En dessous, une ou deux offres atypiques la déplacent de plusieurs milliers
 * d'euros d'un jour à l'autre : on affiche « effectif insuffisant ». 30 est le
 * seuil usuel en statistique descriptive (règle empirique du « n ≥ 30 »).
 */
export const MIN_SALARY_SAMPLE = 30;

/** Médiane à publier, ou `null` si l'effectif est trop faible pour qu'elle soit stable. Arrondie à l'euro. */
export function publishableMedian(median: number | null, sampleSize: number): number | null {
  if (median === null || sampleSize < MIN_SALARY_SAMPLE) return null;
  return Math.round(median);
}

/**
 * Paliers proposés par le filtre de salaire des offres, en euros brut annuel
 * temps plein. Pas de 5 000 € jusqu'à 50 000 € (là où se trouve l'essentiel
 * des offres, autour du SMIC annuel d'environ 21 600 €), puis de 10 000 €.
 * Choix d'ergonomie : le backend accepte toute valeur entière.
 */
export const SALARY_FILTER_STEPS = [20_000, 25_000, 30_000, 35_000, 40_000, 45_000, 50_000, 60_000, 70_000, 80_000] as const;
