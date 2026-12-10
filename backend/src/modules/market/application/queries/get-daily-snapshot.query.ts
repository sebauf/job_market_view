import { Injectable } from '@nestjs/common';
import { DailyStatsScope } from '../../domain/daily-stats-scope';
import { DailyStatsReadModel } from '../ports/daily-stats.read-model';
import { DailyFiguresView, DailyPhotoView, toFigures, toPhoto } from './daily-stats.views';

export interface DailySnapshot extends DailyPhotoView {
  romeCode: string | null;
  romeLabel: string | null;
  departementCode: string | null;
  departementName: string | null;
  /** `null` avant la première photographie ou si le périmètre n'a aucune offre ce jour-là. */
  figures: DailyFiguresView | null;
}

/** Chiffres du jour d'un périmètre (France, métier, département ou les deux), d'après la dernière photographie. */
@Injectable()
export class GetDailySnapshotQuery {
  constructor(private readonly stats: DailyStatsReadModel) {}

  async execute(input: { rome?: unknown; departement?: unknown }): Promise<DailySnapshot> {
    const scope = DailyStatsScope.create(input);
    const date = await this.stats.latestDate();
    const row = date === null ? null : await this.stats.row(scope, date);
    return {
      ...toPhoto(row, date),
      romeCode: scope.romeCode?.value ?? null,
      romeLabel: row?.romeLabel ?? null,
      departementCode: scope.departementCode?.value ?? null,
      departementName: row?.departementName ?? null,
      figures: row ? toFigures(row) : null,
    };
  }
}
