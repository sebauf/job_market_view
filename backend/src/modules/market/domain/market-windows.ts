import { InvalidMarketParameter } from './market.errors';

/** Fenêtre des indicateurs « récents » (nouvelles offres, offres fermées), en jours. */
export const RECENT_WINDOW_DAYS = 7;
/** Profondeur de la courbe des salaires, en mois calendaires (mois en cours compris). */
export const SALARY_TREND_MONTHS = 12;
/** Métiers listés par défaut, et plafond, dans le classement des métiers qui recrutent. */
export const DEFAULT_TOP_JOBS = 20;
export const MAX_TOP_JOBS = 100;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Début de la fenêtre récente. */
export function recentWindowStart(now: Date): Date {
  return new Date(now.getTime() - RECENT_WINDOW_DAYS * DAY_MS);
}

/**
 * Les `SALARY_TREND_MONTHS` derniers mois au format `AAAA-MM`, du plus ancien
 * au mois en cours, en UTC — le format des 7 premiers caractères de
 * `payload.dateCreation`, qui est en UTC.
 */
export function trendMonths(now: Date): string[] {
  const months: string[] = [];
  for (let back = SALARY_TREND_MONTHS - 1; back >= 0; back--) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    months.push(date.toISOString().slice(0, 7));
  }
  return months;
}

/** Nombre de métiers demandé, borné. */
export function parseTopJobsLimit(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_TOP_JOBS;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > MAX_TOP_JOBS) {
    throw new InvalidMarketParameter(`limit doit être un entier entre 1 et ${MAX_TOP_JOBS}`);
  }
  return value;
}
