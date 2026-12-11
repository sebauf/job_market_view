import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from 'src/shared/infrastructure/clock/clock';
import { DailyStatsReadModel } from './application/ports/daily-stats.read-model';
import { MarketReadModel } from './application/ports/market.read-model';
import { GetDailyHistoryQuery } from './application/queries/get-daily-history.query';
import { GetDailyJobsQuery } from './application/queries/get-daily-jobs.query';
import { GetDailySnapshotQuery } from './application/queries/get-daily-snapshot.query';
import { GetDepartementsQuery } from './application/queries/get-departements.query';
import { GetJobBridgesQuery } from './application/queries/get-job-bridges.query';
import { GetMarketHistoryQuery } from './application/queries/get-market-history.query';
import { GetHiringCompaniesQuery } from './application/queries/get-hiring-companies.query';
import { GetJobAccessQuery } from './application/queries/get-job-access.query';
import { GetJobProfileQuery } from './application/queries/get-job-profile.query';
import { GetJobSheetQuery } from './application/queries/get-job-sheet.query';
import { GetJobTreeQuery } from './application/queries/get-job-tree.query';
import { GetJobseekersQuery } from './application/queries/get-jobseekers.query';
import { GetMarketFiltersQuery } from './application/queries/get-market-filters.query';
import { GetMarketOverviewQuery } from './application/queries/get-market-overview.query';
import { GetRegionsQuery } from './application/queries/get-regions.query';
import { GetSalaryTrendQuery } from './application/queries/get-salary-trend.query';
import { GetTopJobsQuery } from './application/queries/get-top-jobs.query';
import { MongoDailyStatsReadModel } from './infrastructure/mongo-daily-stats.read-model';
import { MongoMarketReadModel } from './infrastructure/mongo-market.read-model';
import { DailyStatsController } from './interface/daily-stats.controller';
import { MarketController } from './interface/market.controller';

/**
 * Contexte Market — indicateurs agrégés du marché de l'emploi, en lecture
 * seule. Seul propriétaire de la politique de salaire (`salary-policy.ts`).
 *
 * Deux sources : les agrégats calculés à la demande sur `offers` (par région)
 * et la photographie quotidienne `market_stats_daily` écrite par le pipeline
 * (par métier et par département, avec son historique).
 */
@Module({
  controllers: [MarketController, DailyStatsController],
  providers: [
    GetMarketOverviewQuery,
    GetTopJobsQuery,
    GetSalaryTrendQuery,
    GetRegionsQuery,
    GetMarketFiltersQuery,
    GetJobTreeQuery,
    GetJobSheetQuery,
    GetJobProfileQuery,
    GetJobBridgesQuery,
    GetMarketHistoryQuery,
    GetHiringCompaniesQuery,
    GetJobAccessQuery,
    GetJobseekersQuery,
    GetDailySnapshotQuery,
    GetDepartementsQuery,
    GetDailyJobsQuery,
    GetDailyHistoryQuery,
    { provide: CLOCK, useValue: systemClock },
    { provide: MarketReadModel, useClass: MongoMarketReadModel },
    { provide: DailyStatsReadModel, useClass: MongoDailyStatsReadModel },
  ],
})
export class MarketModule {}
