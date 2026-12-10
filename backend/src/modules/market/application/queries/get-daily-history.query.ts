import { Injectable } from '@nestjs/common';
import { DailyStatsScope } from '../../domain/daily-stats-scope';
import { historyStartDate, parseHistoryDays } from '../../domain/market-windows';
import { DailyStatsReadModel } from '../ports/daily-stats.read-model';
import { DailyFiguresView, toFigures } from './daily-stats.views';

export interface DailyHistoryPoint {
  date: string;
  /** Balayage incomplet ce jour-là : à lire avec prudence (stock plausible, flux sous-estimés). */
  scanComplete: boolean;
  figures: DailyFiguresView;
}

export interface DailyHistory {
  romeCode: string | null;
  departementCode: string | null;
  days: number;
  points: DailyHistoryPoint[];
}

/** Évolution jour par jour d'un périmètre, sur les `days` derniers jours photographiés. */
@Injectable()
export class GetDailyHistoryQuery {
  constructor(private readonly stats: DailyStatsReadModel) {}

  async execute(input: { rome?: unknown; departement?: unknown; days?: unknown }): Promise<DailyHistory> {
    const scope = DailyStatsScope.create(input);
    const days = parseHistoryDays(input.days);
    const latest = await this.stats.latestDate();
    const rows = latest === null ? [] : await this.stats.history(scope, historyStartDate(latest, days));
    return {
      romeCode: scope.romeCode?.value ?? null,
      departementCode: scope.departementCode?.value ?? null,
      days,
      points: rows.map((row) => ({ date: row.date, scanComplete: row.scanComplete, figures: toFigures(row) })),
    };
  }
}
