import { InvalidMarketParameter } from './market.errors';

/** Fenêtre des indicateurs « récents » (nouvelles offres, offres fermées), en jours. */
export const RECENT_WINDOW_DAYS = 7;
/** Profondeur de la courbe des salaires, en mois calendaires (mois en cours compris). */
export const SALARY_TREND_MONTHS = 12;
/** Métiers listés par défaut, et plafond, dans le classement des métiers qui recrutent. */
export const DEFAULT_TOP_JOBS = 20;
export const MAX_TOP_JOBS = 100;

/**
 * Profondeur par défaut et maximale des courbes quotidiennes, en jours : un
 * trimestre se lit d'un coup d'œil sur un téléphone ; 400 jours couvrent une
 * année entière, pour comparer un mois à celui de l'an passé.
 */
export const DEFAULT_HISTORY_DAYS = 90;
export const MAX_HISTORY_DAYS = 400;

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

/** Nombre de jours de courbe demandé, borné. */
export function parseHistoryDays(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_HISTORY_DAYS;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > MAX_HISTORY_DAYS) {
    throw new InvalidMarketParameter(`days doit être un entier entre 1 et ${MAX_HISTORY_DAYS}`);
  }
  return value;
}

/** Premier jour (`AAAA-MM-JJ`) d'une courbe de `days` jours finissant le jour `lastDate`, inclus. */
export function historyStartDate(lastDate: string, days: number): string {
  const end = new Date(`${lastDate}T00:00:00Z`);
  return new Date(end.getTime() - (days - 1) * DAY_MS).toISOString().slice(0, 10);
}
