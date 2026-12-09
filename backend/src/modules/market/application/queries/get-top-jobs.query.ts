import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, Clock } from 'src/shared/infrastructure/clock/clock';
import { MarketScope } from '../../domain/market-scope';
import { parseTopJobsLimit, RECENT_WINDOW_DAYS, recentWindowStart } from '../../domain/market-windows';
import { MarketReadModel } from '../ports/market.read-model';
import { SalaryView, toSalaryView } from './market.views';

export interface TopJobView {
  romeCode: string;
  romeLabel: string | null;
  openOffers: number;
  newOffers: number;
  salary: SalaryView;
}

export interface TopJobs {
  regionCode: string | null;
  recentWindowDays: number;
  jobs: TopJobView[];
}

/** Métiers qui recrutent : classés par offres ouvertes, France entière ou dans une région. */
@Injectable()
export class GetTopJobsQuery {
  constructor(
    private readonly market: MarketReadModel,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(input: { region?: unknown; limit?: unknown }): Promise<TopJobs> {
    const scope = MarketScope.create({ region: input.region });
    const limit = parseTopJobsLimit(input.limit);
    const jobs = await this.market.topJobs(scope, recentWindowStart(this.clock()), limit);
    return {
      regionCode: scope.regionCode?.value ?? null,
      recentWindowDays: RECENT_WINDOW_DAYS,
      jobs: jobs.map((job) => ({ ...job, salary: toSalaryView(job.salary) })),
    };
  }
}
