/**
 * Accès à l'emploi des demandeurs d'emploi d'un couple métier recherché ×
 * département, selon France Travail (API « Accès à l'emploi », collection
 * `ft_job_access` écrite par pipeline/src/collect/job_access.py), à la
 * dernière période publiée pour ce couple.
 */
export interface JobAccessDuration {
  /** Code de la nomenclature `DUREEEMP` (`SUP1M` : emploi de plus d'un mois). */
  code: string;
  label: string | null;
  /** Demandeurs A, B revenus à l'emploi dans les 6 mois. */
  count: number | null;
  /** Taux d'accès à l'emploi à 6 mois, en pourcentage (0 à 100). */
  rate: number | null;
}

export interface JobAccessCouple {
  departementCode: string;
  departementName: string | null;
  romeCode: string;
  /** `2025T4` ou `2025` selon le type de période servi par l'API. */
  period: string | null;
  durations: JobAccessDuration[];
}

/**
 * Durée d'emploi mise en avant : plus d'un mois (`SUP1M`), la définition du
 * taux d'accès à l'emploi donnée par France Travail (« un emploi d'au moins
 * un mois dans les 6 mois », fiche data.gouv.fr de l'API).
 */
export const MAIN_DURATION = 'SUP1M';

/**
 * Demandeurs (estimés) sous lesquels un taux n'est pas publié : 30, même
 * seuil que la médiane des salaires (`MIN_SALARY_SAMPLE`) et le ratio
 * demandeurs par offre (`MIN_OFFERS_FOR_RATIO`). L'API ne donne pas
 * l'effectif de départ : il est estimé par retours ÷ taux.
 */
export const MIN_COHORT = 30;

/** Demandeurs de départ estimés (retours ÷ taux) ; `null` si l'un manque ou si le taux est nul. */
export function cohortSize(duration: Pick<JobAccessDuration, 'count' | 'rate'>): number | null {
  if (duration.count === null || duration.rate === null || duration.rate <= 0) return null;
  return (duration.count * 100) / duration.rate;
}

/** Taux publiable : `null` sous `MIN_COHORT` demandeurs estimés. */
export function publishableRate(duration: Pick<JobAccessDuration, 'count' | 'rate'>): number | null {
  const cohort = cohortSize(duration);
  return cohort === null || cohort < MIN_COHORT ? null : duration.rate;
}

/** Taux de plusieurs départements, pondéré par leurs demandeurs estimés : Σ retours ÷ Σ demandeurs. */
export function pooledRate(durations: Pick<JobAccessDuration, 'count' | 'rate'>[]): number | null {
  let returns = 0;
  let cohort = 0;
  for (const duration of durations) {
    const size = cohortSize(duration);
    if (size === null) continue;
    returns += duration.count!;
    cohort += size;
  }
  return cohort < MIN_COHORT ? null : (returns * 100) / cohort;
}
