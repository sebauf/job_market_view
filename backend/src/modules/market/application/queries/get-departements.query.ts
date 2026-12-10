import { Injectable } from '@nestjs/common';
import { DailyStatsScope } from '../../domain/daily-stats-scope';
import { DailyStatsReadModel } from '../ports/daily-stats.read-model';
import { byOpenOffers, DailyFiguresView, DailyPhotoView, departementLabel, toFigures, toPhoto } from './daily-stats.views';

export interface DepartementView {
  departementCode: string;
  departementName: string;
  figures: DailyFiguresView;
}

export interface DepartementBreakdown extends DailyPhotoView {
  romeCode: string | null;
  departements: DepartementView[];
}

/** Départements classés par offres ouvertes, pour un métier ou tous, d'après la dernière photographie. */
@Injectable()
export class GetDepartementsQuery {
  constructor(private readonly stats: DailyStatsReadModel) {}

  async execute(input: { rome?: unknown }): Promise<DepartementBreakdown> {
    const romeCode = DailyStatsScope.create({ rome: input.rome }).romeCode?.value ?? null;
    const date = await this.stats.latestDate();
    const rows = date === null ? [] : await this.stats.departements(romeCode, date);
    return {
      ...toPhoto(rows[0], date),
      romeCode,
      departements: [...rows].sort(byOpenOffers).map((row) => ({
        departementCode: row.departementCode ?? '',
        departementName: departementLabel(row),
        figures: toFigures(row),
      })),
    };
  }
}
