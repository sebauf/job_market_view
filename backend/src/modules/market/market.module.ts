import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from 'src/shared/infrastructure/clock/clock';
import { MarketReadModel } from './application/ports/market.read-model';
import { GetMarketFiltersQuery } from './application/queries/get-market-filters.query';
import { GetMarketOverviewQuery } from './application/queries/get-market-overview.query';
import { GetRegionsQuery } from './application/queries/get-regions.query';
import { GetSalaryTrendQuery } from './application/queries/get-salary-trend.query';
import { GetTopJobsQuery } from './application/queries/get-top-jobs.query';
import { MongoMarketReadModel } from './infrastructure/mongo-market.read-model';
import { MarketController } from './interface/market.controller';

/**
 * Contexte Market — indicateurs agrégés du marché de l'emploi, en lecture
 * seule. Seul propriétaire de la politique de salaire (`salary-policy.ts`).
 */
@Module({
  controllers: [MarketController],
  providers: [
    GetMarketOverviewQuery,
    GetTopJobsQuery,
    GetSalaryTrendQuery,
    GetRegionsQuery,
    GetMarketFiltersQuery,
    { provide: CLOCK, useValue: systemClock },
    { provide: MarketReadModel, useClass: MongoMarketReadModel },
  ],
})
export class MarketModule {}
