import { Injectable } from '@nestjs/common';
import { RomeCode } from 'src/shared/domain/rome-code';
import { periodLabel } from '../../domain/ft-market';
import { JobAccessCouple, MAIN_DURATION, MIN_COHORT, pooledRate, publishableRate } from '../../domain/job-access';
import { MarketReadModel } from '../ports/market.read-model';

export interface JobAccessDurationView {
  code: string;
  label: string;
  /** Retours à l'emploi, somme des départements. */
  count: number;
  /** Taux pondéré par les demandeurs estimés, en % ; `null` sous `minCohort`. */
  rate: number | null;
}

export interface JobAccessDepartementView {
  departementCode: string;
  departementName: string;
  /** Retours en emploi de plus d'un mois. */
  count: number | null;
  /** Taux d'accès à un emploi de plus d'un mois, en % ; `null` sous `minCohort` demandeurs estimés. */
  rate: number | null;
}

export interface JobAccessView {
  romeCode: string;
  /** Dernière période publiée (`2025T4`, ou `2025` si l'API sert des années) ; `null` sans données. */
  period: string | null;
  periodLabel: string | null;
  minCohort: number;
  mainDuration: string;
  /** Toutes durées d'emploi, somme des départements collectés. */
  durations: JobAccessDurationView[];
  /** Par taux décroissant, taux masqués en fin de liste. */
  departements: JobAccessDepartementView[];
}

/**
 * Chances de retour à l'emploi : part des demandeurs d'emploi (A, B) qui
 * recherchent ce métier et ont retrouvé un emploi dans les 6 mois, par
 * département, à la dernière période publiée. Les couples restés à une
 * période plus ancienne (relecture en cours) sont écartés.
 */
@Injectable()
export class GetJobAccessQuery {
  constructor(private readonly market: MarketReadModel) {}

  async execute(input: { rome?: unknown }): Promise<JobAccessView> {
    const rome = RomeCode.create(input.rome).value;
    const couples = await this.market.jobAccess(rome);
    const period = couples.map((couple) => couple.period).filter((value): value is string => value !== null).sort().at(-1) ?? null;
    const current = couples.filter((couple) => period !== null && couple.period === period);
    return {
      romeCode: rome,
      period,
      periodLabel: period === null ? null : accessPeriodLabel(period),
      minCohort: MIN_COHORT,
      mainDuration: MAIN_DURATION,
      durations: durationTotals(current),
      departements: current.map(departementView).sort(byRateDescending),
    };
  }
}

/** `2025T4` -> « 4e trimestre 2025 » ; `2025` -> « année 2025 ». */
export function accessPeriodLabel(period: string): string {
  return /^\d{4}$/.test(period) ? `année ${period}` : periodLabel(period);
}

function durationTotals(couples: JobAccessCouple[]): JobAccessDurationView[] {
  const byCode = new Map<string, { label: string; items: { count: number | null; rate: number | null }[] }>();
  for (const duration of couples.flatMap((couple) => couple.durations)) {
    const entry = byCode.get(duration.code) ?? { label: duration.label ?? duration.code, items: [] };
    entry.items.push(duration);
    byCode.set(duration.code, entry);
  }
  return [...byCode.entries()]
    .map(([code, { label, items }]) => ({
      code,
      label,
      count: items.reduce((total, item) => total + (item.count ?? 0), 0),
      rate: pooledRate(items),
    }))
    .sort((a, b) => Number(b.code === MAIN_DURATION) - Number(a.code === MAIN_DURATION) || a.code.localeCompare(b.code));
}

function departementView(couple: JobAccessCouple): JobAccessDepartementView {
  const main = couple.durations.find((duration) => duration.code === MAIN_DURATION);
  return {
    departementCode: couple.departementCode,
    departementName: couple.departementName ?? couple.departementCode,
    count: main?.count ?? null,
    rate: main === undefined ? null : publishableRate(main),
  };
}

function byRateDescending(a: JobAccessDepartementView, b: JobAccessDepartementView): number {
  return (b.rate ?? -1) - (a.rate ?? -1) || a.departementCode.localeCompare(b.departementCode);
}
