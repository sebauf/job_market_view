import { jobseekersPerOffer } from './ft-market';

/**
 * Historique trimestriel d'un métier selon France Travail (API « Marché du
 * travail », champ `series` de `ft_market_quarterly`), disponible depuis le
 * 1er trimestre 2021 : bien avant notre propre collecte, qui ne remonte qu'au
 * premier balayage.
 */
export interface FtMarketPoint {
  /** `2026T2`. */
  period: string;
  /** Offres enregistrées dans le trimestre, toutes sources. */
  offersAll: number | null;
  /** Dont offres déposées à France Travail. */
  offersFt: number | null;
  /** Offres enregistrées sur les 12 derniers mois, toutes sources. */
  offersAll12m: number | null;
  /** Demandeurs d'emploi en catégories A, B, C en fin de trimestre. */
  jobseekersAbc: number | null;
  /** Dont catégorie A. */
  jobseekersA: number | null;
}

export interface FtMarketCoupleSeries {
  departementCode: string;
  departementName: string | null;
  points: FtMarketPoint[];
}

export interface FtMarketTotal {
  period: string;
  offersAll: number;
  offersFt: number;
  offersAll12m: number;
  jobseekersAbc: number;
  jobseekersA: number;
  /** Demandeurs A, B, C par offre du trimestre ; `null` sous `MIN_OFFERS_FOR_RATIO` offres. */
  jobseekersPerOffer: number | null;
  /** Départements qui publient ce trimestre. */
  departements: number;
}

/**
 * Part minimale des départements récents qui doivent publier le dernier
 * trimestre pour qu'il soit affiché : 95 %. Après une nouvelle publication,
 * le pipeline relit les ~62 000 couples en six nuits (`COUPLES_PER_RUN`,
 * pipeline/src/collect/ft_market_stats.py) ; pendant ce temps, une partie
 * des départements s'arrête encore au trimestre précédent et la somme du
 * dernier chuterait à tort. 5 % de marge laissent passer un département qui
 * cesse vraiment de publier.
 */
export const MIN_PERIOD_COVERAGE = 0.95;

/** Trimestres d'écart pour la comparaison « sur un an » : 4, même trimestre, pour neutraliser la saisonnalité. */
export const QUARTERS_PER_YEAR = 4;

const PERIOD_PATTERN = /^\d{4}T[1-4]$/;

/** Somme, trimestre par trimestre, des séries de plusieurs départements ; trimestres du plus ancien au plus récent. */
export function sumSeries(couples: FtMarketCoupleSeries[]): FtMarketTotal[] {
  const totals = new Map<string, FtMarketTotal>();
  for (const couple of couples) {
    for (const point of couple.points) {
      if (!PERIOD_PATTERN.test(point.period)) continue;
      const total = totals.get(point.period) ?? emptyTotal(point.period);
      total.offersAll += point.offersAll ?? 0;
      total.offersFt += point.offersFt ?? 0;
      total.offersAll12m += point.offersAll12m ?? 0;
      total.jobseekersAbc += point.jobseekersAbc ?? 0;
      total.jobseekersA += point.jobseekersA ?? 0;
      total.departements += 1;
      totals.set(point.period, total);
    }
  }
  return [...totals.values()]
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((total) => ({ ...total, jobseekersPerOffer: jobseekersPerOffer(total.offersAll, total.jobseekersAbc) }));
}

/**
 * Dernier trimestre encore en cours de relecture, `null` s'il n'y en a pas :
 * parmi les départements dont la série s'arrête au dernier trimestre publié
 * ou au précédent, moins de `MIN_PERIOD_COVERAGE` ont déjà le dernier. Un
 * département dont la série s'arrête plus tôt (métier disparu sur place)
 * n'entre pas dans le compte.
 */
export function pendingPeriod(couples: FtMarketCoupleSeries[]): string | null {
  const lastPeriods = couples
    .map((couple) => lastPeriodOf(couple.points))
    .filter((period): period is string => period !== null);
  const latest = lastPeriods.sort().at(-1);
  if (latest === undefined) return null;
  const previous = shiftPeriod(latest, -1);
  const upToDate = lastPeriods.filter((period) => period === latest).length;
  const recent = lastPeriods.filter((period) => period === latest || period === previous).length;
  return upToDate < MIN_PERIOD_COVERAGE * recent ? latest : null;
}

function lastPeriodOf(points: FtMarketPoint[]): string | null {
  const periods = points.map((point) => point.period).filter((period) => PERIOD_PATTERN.test(period));
  return periods.length === 0 ? null : periods.sort().at(-1)!;
}

/** Variation relative (`0.12` = +12 %) ; `null` si la base est nulle. */
export function relativeChange(current: number, previous: number): number | null {
  return previous === 0 ? null : (current - previous) / previous;
}

export interface YearOverYear {
  /** Trimestre de comparaison, un an plus tôt. */
  previousPeriod: string;
  /** Offres sur 12 mois glissants : lisse les à-coups d'un trimestre. */
  offersAll12m: number | null;
  /** Demandeurs A, B, C en fin de trimestre. */
  jobseekersAbc: number | null;
}

/** Évolution du dernier trimestre par rapport au même trimestre un an plus tôt ; `null` sans ce point de comparaison. */
export function yearOverYear(totals: FtMarketTotal[]): YearOverYear | null {
  const latest = totals.at(-1);
  if (latest === undefined) return null;
  const previousPeriod = shiftPeriod(latest.period, -QUARTERS_PER_YEAR);
  const previous = totals.find((total) => total.period === previousPeriod);
  if (previous === undefined) return null;
  return {
    previousPeriod,
    offersAll12m: relativeChange(latest.offersAll12m, previous.offersAll12m),
    jobseekersAbc: relativeChange(latest.jobseekersAbc, previous.jobseekersAbc),
  };
}

/** `2026T2` décalé de `quarters` trimestres (`-4` -> `2025T2`). */
export function shiftPeriod(period: string, quarters: number): string {
  const [year, quarter] = period.split('T').map(Number);
  const index = year * 4 + (quarter - 1) + quarters;
  return `${Math.floor(index / 4)}T${(index % 4) + 1}`;
}

function emptyTotal(period: string): FtMarketTotal {
  return { period, offersAll: 0, offersFt: 0, offersAll12m: 0, jobseekersAbc: 0, jobseekersA: 0, jobseekersPerOffer: null, departements: 0 };
}
