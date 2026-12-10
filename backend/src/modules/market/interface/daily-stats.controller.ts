import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GetDailyHistoryQuery } from '../application/queries/get-daily-history.query';
import { GetDailyJobsQuery } from '../application/queries/get-daily-jobs.query';
import { GetDailySnapshotQuery } from '../application/queries/get-daily-snapshot.query';
import { GetDepartementsQuery } from '../application/queries/get-departements.query';
import { DailyHistoryQueryDto, DailyJobsQueryDto, DailyScopeQueryDto, DepartementsQueryDto } from './dto/daily-stats.query';
import {
  DailyHistoryResponse,
  DailyJobsResponse,
  DailySnapshotResponse,
  DepartementBreakdownResponse,
} from './dto/daily-stats.response';

/** Photographie quotidienne calculée par le pipeline : par métier, par département, et leur évolution. */
@ApiBearerAuth()
@ApiTags('market')
@Controller('market/daily')
export class DailyStatsController {
  constructor(
    private readonly snapshot: GetDailySnapshotQuery,
    private readonly departementBreakdown: GetDepartementsQuery,
    private readonly jobRanking: GetDailyJobsQuery,
    private readonly dailyHistory: GetDailyHistoryQuery,
  ) {}

  @Get('snapshot')
  @ApiOperation({ summary: 'Chiffres du jour : offres, ancienneté, salaires (France, métier, département ou les deux)' })
  @ApiResponse({ status: 200, type: DailySnapshotResponse })
  getSnapshot(@Query() query: DailyScopeQueryDto): Promise<DailySnapshotResponse> {
    return this.snapshot.execute(query);
  }

  @Get('departements')
  @ApiOperation({ summary: 'Départements classés par offres ouvertes, pour un métier ou tous' })
  @ApiResponse({ status: 200, type: DepartementBreakdownResponse })
  getDepartements(@Query() query: DepartementsQueryDto): Promise<DepartementBreakdownResponse> {
    return this.departementBreakdown.execute(query);
  }

  @Get('jobs')
  @ApiOperation({ summary: 'Métiers classés par offres ouvertes, dans un département ou France entière' })
  @ApiResponse({ status: 200, type: DailyJobsResponse })
  getJobs(@Query() query: DailyJobsQueryDto): Promise<DailyJobsResponse> {
    return this.jobRanking.execute(query);
  }

  @Get('history')
  @ApiOperation({ summary: 'Évolution jour par jour d’un périmètre' })
  @ApiResponse({ status: 200, type: DailyHistoryResponse })
  getHistory(@Query() query: DailyHistoryQueryDto): Promise<DailyHistoryResponse> {
    return this.dailyHistory.execute(query);
  }
}
