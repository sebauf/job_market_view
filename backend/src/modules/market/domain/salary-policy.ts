/**
 * Politique de publication des salaires — seul propriétaire de ces règles.
 *
 * Le salaire comparé est le **brut annuel équivalent temps plein** (35 h)
 * calculé par le pipeline (`normalized.salary.fullTimeAnnualMin/Max`, cf.
 * pipeline/src/refine/salary.py) : le milieu de la fourchette quand le
 * recruteur en donne une.
 */

/**
 * Effectif minimal d'offres à salaire exploitable pour publier une médiane.
 * En dessous, une ou deux offres atypiques la déplacent de plusieurs milliers
 * d'euros d'un jour à l'autre : on affiche « effectif insuffisant ». 30 est le
 * seuil usuel en statistique descriptive (règle empirique du « n ≥ 30 »).
 */
export const MIN_SALARY_SAMPLE = 30;

/**
 * Drapeaux du pipeline qui écartent une offre du calcul. Le pipeline ne
 * corrige rien en silence : c'est ici qu'on décide.
 * - `min_above_max` : fourchette incohérente, le milieu ne veut rien dire ;
 * - `below_minimum_wage` : sous 95 % du SMIC temps plein, presque toujours
 *   un temps partiel non déclaré ou une erreur de période ;
 * - `implausibly_high` : au-delà de 300 000 € brut annuel, une erreur de
 *   saisie (zéros en trop, période annuelle au lieu de mensuelle).
 * `assumed_full_time` n'écarte pas l'offre : c'est une hypothèse, pas une
 * anomalie.
 */
export const EXCLUDED_SALARY_FLAGS = ['min_above_max', 'below_minimum_wage', 'implausibly_high'] as const;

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
