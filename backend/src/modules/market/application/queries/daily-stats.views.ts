import { UNKNOWN_CODE } from '../../domain/daily-stats-scope';
import { MIN_SALARY_SAMPLE } from '../../domain/salary-policy';
import { AgeDistribution, DailyStatsRow, Distribution } from '../ports/daily-stats.read-model';

/** Libellés des cases sans métier ou sans département connu. */
export const NO_DEPARTEMENT_LABEL = 'Sans département précis';
export const NO_ROME_LABEL = 'Métier non renseigné';

/** Distribution des salaires telle que l'API la publie : masquée sous l'effectif minimal, effectif toujours donné. */
export interface SalaryDistributionView extends Distribution {
  minSampleSize: number;
}

/** Chiffres d'une ligne de la photographie, prêts à afficher. */
export interface DailyFiguresView {
  openOffers: number;
  newOffers: number;
  closedOffers: number;
  /** Jamais masqué (choix produit) : l'effectif accompagne toujours la médiane. */
  age: AgeDistribution;
  lifetime: Distribution;
  salary: SalaryDistributionView;
}

export interface DailyPhotoView {
  date: string | null;
  asOf: string | null;
  scanComplete: boolean | null;
}

export function toSalaryDistribution(salary: Distribution): SalaryDistributionView {
  const publishable = salary.sampleSize >= MIN_SALARY_SAMPLE;
  return {
    sampleSize: salary.sampleSize,
    median: publishable ? salary.median : null,
    q1: publishable ? salary.q1 : null,
    q3: publishable ? salary.q3 : null,
    minSampleSize: MIN_SALARY_SAMPLE,
  };
}

export function toFigures(row: DailyStatsRow): DailyFiguresView {
  return {
    openOffers: row.openOffers,
    newOffers: row.newOffers,
    closedOffers: row.closedOffers,
    age: row.age,
    lifetime: row.lifetime,
    salary: toSalaryDistribution(row.salary),
  };
}

export function toPhoto(row: DailyStatsRow | null | undefined, date: string | null): DailyPhotoView {
  return {
    date,
    asOf: row ? row.asOf.toISOString() : null,
    scanComplete: row ? row.scanComplete : null,
  };
}

export function departementLabel(row: DailyStatsRow): string {
  if (row.departementCode === UNKNOWN_CODE || row.departementCode === null) return NO_DEPARTEMENT_LABEL;
  return row.departementName ?? row.departementCode;
}

export function romeLabel(row: DailyStatsRow): string | null {
  return row.romeCode === UNKNOWN_CODE ? NO_ROME_LABEL : row.romeLabel;
}

/** Classement par offres ouvertes décroissantes, puis par code, pour un ordre stable. */
export function byOpenOffers(a: DailyStatsRow, b: DailyStatsRow): number {
  return b.openOffers - a.openOffers || String(a.romeCode ?? a.departementCode).localeCompare(String(b.romeCode ?? b.departementCode));
}
