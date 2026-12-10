import { Injectable } from '@nestjs/common';
import { DailyStatsScope } from '../../domain/daily-stats-scope';
import { parseTopJobsLimit } from '../../domain/market-windows';
import { DailyStatsReadModel } from '../ports/daily-stats.read-model';
import { byOpenOffers, DailyFiguresView, DailyPhotoView, romeLabel, toFigures, toPhoto } from './daily-stats.views';

export interface DailyJobView {
  romeCode: string;
  romeLabel: string | null;
  figures: DailyFiguresView;
}

export interface DailyJobs extends DailyPhotoView {
  departementCode: string | null;
  /** Métiers présents ce jour-là dans le périmètre, avant la limite. */
  totalJobs: number;
  jobs: DailyJobView[];
}

/** Métiers classés par offres ouvertes, dans un département ou France entière, d'après la dernière photographie. */
@Injectable()
export class GetDailyJobsQuery {
  constructor(private readonly stats: DailyStatsReadModel) {}

  async execute(input: { departement?: unknown; limit?: unknown }): Promise<DailyJobs> {
    const departementCode = DailyStatsScope.create({ departement: input.departement }).departementCode?.value ?? null;
    const limit = parseTopJobsLimit(input.limit);
    const date = await this.stats.latestDate();
    const rows = date === null ? [] : await this.stats.jobs(departementCode, date);
    return {
      ...toPhoto(rows[0], date),
      departementCode,
      totalJobs: rows.length,
      jobs: [...rows]
        .sort(byOpenOffers)
        .slice(0, limit)
        .map((row) => ({ romeCode: row.romeCode ?? '', romeLabel: romeLabel(row), figures: toFigures(row) })),
    };
  }
}
