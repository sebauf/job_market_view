import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, Clock } from 'src/shared/infrastructure/clock/clock';
import { MarketScope } from '../../domain/market-scope';
import { RECENT_WINDOW_DAYS, recentWindowStart } from '../../domain/market-windows';
import { MarketReadModel } from '../ports/market.read-model';
import { ContractShareView, isoOrNull, SalaryView, toContractShares, toSalaryView } from './market.views';

export interface MarketOverview {
  /** Date de la photographie : début du dernier balayage complet. */
  dataAsOf: string | null;
  romeCode: string | null;
  romeLabel: string | null;
  regionCode: string | null;
  openOffers: number;
  recentWindowDays: number;
  newOffers: number;
  closedOffers: number;
  salary: SalaryView;
  contracts: ContractShareView[];
}

/** Chiffres clés d'un périmètre (France entière, un métier, une région, ou les deux). */
@Injectable()
export class GetMarketOverviewQuery {
  constructor(
    private readonly market: MarketReadModel,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: { rome?: unknown; region?: unknown }): Promise<MarketOverview> {
    const scope = MarketScope.create(input);
    const since = recentWindowStart(this.clock());
    const [scans, stock, newOffers, closedOffers, romeLabel] = await Promise.all([
      this.market.scanDates(),
      this.market.openStock(scope),
      this.market.countPublishedSince(scope, since),
      this.market.countClosedSince(scope, since),
      scope.romeCode === null ? Promise.resolve(null) : this.market.romeLabel(scope.romeCode.value),
    ]);
    return {
      dataAsOf: isoOrNull(scans.latestComplete),
      romeCode: scope.romeCode?.value ?? null,
      romeLabel,
      regionCode: scope.regionCode?.value ?? null,
      openOffers: stock.openOffers,
      recentWindowDays: RECENT_WINDOW_DAYS,
      newOffers,
      closedOffers,
      salary: toSalaryView(stock.salary),
      contracts: toContractShares(stock.contracts, stock.openOffers),
    };
  }
}
