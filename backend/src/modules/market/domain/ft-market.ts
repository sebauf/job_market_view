/**
 * Offres et demandeurs d'emploi d'un couple métier × département, selon
 * France Travail (API « Marché du travail », collection `ft_market_quarterly`
 * écrite par pipeline/src/collect/ft_market_stats.py), au dernier trimestre
 * publié pour ce couple.
 */
export interface FtMarketCouple {
  departementCode: string;
  departementName: string | null;
  romeCode: string;
  /** `2026T2` ; `null` si l'API ne publie rien pour ce couple. */
  period: string | null;
  /** Offres enregistrées dans le trimestre, toutes sources (France Travail et partenaires). */
  offersAll: number | null;
  /** Dont offres déposées à France Travail. */
  offersFt: number | null;
  /** Demandeurs d'emploi en catégories A, B, C en fin de trimestre. */
  jobseekersAbc: number | null;
  /** Dont catégorie A (sans aucune activité). */
  jobseekersA: number | null;
}

/**
 * Offres du trimestre sous lesquelles le nombre de demandeurs par offre n'est
 * pas publié : 30. L'API arrondit ses effectifs à la dizaine ; sous 30 offres,
 * l'arrondi seul déplace le ratio de plus de 15 % (5 / 30), et un couple à
 * « 0 offre » peut en compter quatre. Même seuil, par cohérence, que la
 * médiane de salaire (`MIN_SALARY_SAMPLE`).
 */
export const MIN_OFFERS_FOR_RATIO = 30;

/** Demandeurs (A, B, C) par offre du trimestre ; `null` si trop peu d'offres ou une valeur manque. */
export function jobseekersPerOffer(offersAll: number | null, jobseekersAbc: number | null): number | null {
  if (offersAll === null || jobseekersAbc === null || offersAll < MIN_OFFERS_FOR_RATIO) return null;
  return jobseekersAbc / offersAll;
}

/** Trimestre le plus récent parmi `periods` (`AAAAT1` à `AAAAT4`), `null` s'il n'y en a aucun. */
export function latestPeriod(periods: (string | null)[]): string | null {
  const valid = periods.filter((period): period is string => period !== null && /^\d{4}T[1-4]$/.test(period));
  return valid.length === 0 ? null : valid.sort().at(-1)!;
}

/** `2026T2` -> « 2e trimestre 2026 ». */
export function periodLabel(period: string): string {
  const [year, quarter] = period.split('T');
  return `${quarter === '1' ? '1er' : `${quarter}e`} trimestre ${year}`;
}
