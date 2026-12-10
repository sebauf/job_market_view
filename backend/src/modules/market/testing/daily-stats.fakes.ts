import { DailyStatsReadModel, DailyStatsRow } from '../application/ports/daily-stats.read-model';
import { DailyStatsScope } from '../domain/daily-stats-scope';

export const LATEST_DATE = '2026-12-10';

/** Une ligne de photographie plausible ; chaque test ne précise que ce qui compte pour lui. */
export function dailyRow(overrides: Partial<DailyStatsRow> = {}): DailyStatsRow {
  return {
    date: LATEST_DATE,
    asOf: new Date('2026-12-10T01:30:00Z'),
    scanComplete: true,
    romeCode: null,
    romeLabel: null,
    departementCode: null,
    departementName: null,
    openOffers: 100,
    newOffers: 10,
    closedOffers: 8,
    age: { sampleSize: 100, median: 12.5, q1: 4, q3: 30.2, over30DaysShare: 0.25 },
    lifetime: { sampleSize: 8, median: 21, q1: 10, q3: 35 },
    salary: { sampleSize: 40, median: 28_000, q1: 24_000, q3: 33_000 },
    ...overrides,
  };
}

/** Double du port : lignes en mémoire, filtrées comme le ferait la collection. */
export class FakeDailyStatsReadModel extends DailyStatsReadModel {
  readonly calls: { method: string; args: unknown[] }[] = [];

  constructor(
    private readonly rows: (DailyStatsRow & { level: string })[] = [],
    private readonly latest: string | null = LATEST_DATE,
  ) {
    super();
  }

  async latestDate(): Promise<string | null> {
    return this.latest;
  }

  async row(scope: DailyStatsScope, date: string): Promise<DailyStatsRow | null> {
    this.calls.push({ method: 'row', args: [scope.key, date] });
    return this.rows.find((row) => this.inScope(row, scope) && row.date === date) ?? null;
  }

  async departements(romeCode: string | null, date: string): Promise<DailyStatsRow[]> {
    this.calls.push({ method: 'departements', args: [romeCode, date] });
    const level = romeCode === null ? 'departement' : 'rome_departement';
    return this.rows.filter((row) => row.level === level && row.date === date && row.romeCode === romeCode);
  }

  async jobs(departementCode: string | null, date: string): Promise<DailyStatsRow[]> {
    this.calls.push({ method: 'jobs', args: [departementCode, date] });
    const level = departementCode === null ? 'rome' : 'rome_departement';
    return this.rows.filter((row) => row.level === level && row.date === date && row.departementCode === departementCode);
  }

  async history(scope: DailyStatsScope, fromDate: string): Promise<DailyStatsRow[]> {
    this.calls.push({ method: 'history', args: [scope.key, fromDate] });
    return this.rows
      .filter((row) => this.inScope(row, scope) && row.date >= fromDate)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  private inScope(row: DailyStatsRow & { level: string }, scope: DailyStatsScope): boolean {
    return (
      row.level === scope.level &&
      row.romeCode === (scope.romeCode?.value ?? null) &&
      row.departementCode === (scope.departementCode?.value ?? null)
    );
  }
}
