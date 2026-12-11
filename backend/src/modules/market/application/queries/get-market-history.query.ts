import { Injectable } from '@nestjs/common';
import { DepartementCode } from 'src/shared/domain/departement-code';
import { RomeCode } from 'src/shared/domain/rome-code';
import { MIN_OFFERS_FOR_RATIO, periodLabel } from '../../domain/ft-market';
import { FtMarketTotal, pendingPeriod, sumSeries, YearOverYear, yearOverYear } from '../../domain/ft-market-history';
import { MarketReadModel } from '../ports/market.read-model';

export interface MarketHistoryView {
  romeCode: string;
  departementCode: string | null;
  departementName: string | null;
  /** Dernier trimestre affiché, `null` tant que rien n'est collecté. */
  latestPeriod: string | null;
  latestPeriodLabel: string | null;
  /** Trimestre plus récent déjà publié mais encore en cours de relecture, donc pas affiché. */
  pendingPeriod: string | null;
  minOffersForRatio: number;
  points: FtMarketTotal[];
  yearOverYear: YearOverYear | null;
}

/**
 * Le marché d'un métier depuis 2021 selon France Travail : offres
 * enregistrées et demandeurs d'emploi, trimestre par trimestre, pour la
 * somme des départements collectés ou pour un département. Le dernier
 * trimestre n'apparaît qu'une fois relu dans presque tous les départements
 * (`pendingPeriod`).
 */
@Injectable()
export class GetMarketHistoryQuery {
  constructor(private readonly market: MarketReadModel) {}

  async execute(input: { rome?: unknown; departement?: unknown }): Promise<MarketHistoryView> {
    const rome = RomeCode.create(input.rome).value;
    const departement = DepartementCode.optional(input.departement)?.value ?? null;
    const all = await this.market.ftMarketSeries(rome);
    const couples = departement === null ? all : all.filter((couple) => couple.departementCode === departement);
    const pending = pendingPeriod(couples);
    const points = sumSeries(couples).filter((total) => total.period !== pending);
    const latest = points.at(-1)?.period ?? null;
    return {
      romeCode: rome,
      departementCode: departement,
      departementName: departement === null ? null : (couples[0]?.departementName ?? departement),
      latestPeriod: latest,
      latestPeriodLabel: latest === null ? null : periodLabel(latest),
      pendingPeriod: pending,
      minOffersForRatio: MIN_OFFERS_FOR_RATIO,
      points,
      yearOverYear: yearOverYear(points),
    };
  }
}
