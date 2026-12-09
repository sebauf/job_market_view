import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, Clock } from 'src/shared/infrastructure/clock/clock';
import { MarketScope } from '../../domain/market-scope';
import { trendMonths } from '../../domain/market-windows';
import { MarketReadModel } from '../ports/market.read-model';
import { SalaryView, toSalaryView } from './market.views';

export interface SalaryTrendPoint {
  month: string;
  /** Offres créées ce mois-là et vues par la collecte. */
  offers: number;
  salary: SalaryView;
  /**
   * Mois antérieur au début de la collecte : seules les offres encore en
   * ligne au premier balayage y sont comptées, l'échantillon est biaisé
   * (les offres vite pourvues manquent).
   */
  beforeCollection: boolean;
}

export interface SalaryTrend {
  romeCode: string | null;
  regionCode: string | null;
  points: SalaryTrendPoint[];
}

/**
 * Évolution du salaire médian par mois de publication. Un mois sans offre
 * figure quand même, à zéro : la courbe a toujours 12 points.
 */
@Injectable()
export class GetSalaryTrendQuery {
  constructor(
    private readonly market: MarketReadModel,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: { rome?: unknown; region?: unknown }): Promise<SalaryTrend> {
    const scope = MarketScope.create(input);
    const months = trendMonths(this.clock());
    const [stats, scans] = await Promise.all([
      this.market.monthlySalaries(scope, months[0]),
      this.market.scanDates(),
    ]);
    const byMonth = new Map(stats.map((stat) => [stat.month, stat]));
    const firstMonth = scans.first === null ? null : scans.first.toISOString().slice(0, 7);
    return {
      romeCode: scope.romeCode?.value ?? null,
      regionCode: scope.regionCode?.value ?? null,
      points: months.map((month) => {
        const stat = byMonth.get(month);
        return {
          month,
          offers: stat?.offers ?? 0,
          salary: toSalaryView(stat?.salary ?? { median: null, sampleSize: 0 }),
          beforeCollection: firstMonth !== null && month < firstMonth,
        };
      }),
    };
  }
}
