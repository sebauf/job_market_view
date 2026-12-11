import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GetJobBridgesQuery } from '../application/queries/get-job-bridges.query';
import { GetJobProfileQuery } from '../application/queries/get-job-profile.query';
import { GetJobSheetQuery } from '../application/queries/get-job-sheet.query';
import { GetJobTreeQuery } from '../application/queries/get-job-tree.query';
import { GetJobseekersQuery } from '../application/queries/get-jobseekers.query';
import { GetHiringCompaniesQuery } from '../application/queries/get-hiring-companies.query';
import { GetJobAccessQuery } from '../application/queries/get-job-access.query';
import { GetMarketHistoryQuery } from '../application/queries/get-market-history.query';
import { GetMarketFiltersQuery } from '../application/queries/get-market-filters.query';
import { GetMarketOverviewQuery } from '../application/queries/get-market-overview.query';
import { GetRegionsQuery } from '../application/queries/get-regions.query';
import { GetSalaryTrendQuery } from '../application/queries/get-salary-trend.query';
import { GetTopJobsQuery } from '../application/queries/get-top-jobs.query';
import { JobInDepartementQueryDto, JobSheetQueryDto, MarketScopeQueryDto, RegionsQueryDto, TopJobsQueryDto } from './dto/market.query';
import {
  JobBridgesResponse,
  MarketHistoryResponse,
  HiringCompaniesResponse,
  JobAccessResponse,
  JobProfileResponse,
  JobSheetResultResponse,
  JobseekersBreakdownResponse,
  JobTreeResponse,
  MarketFiltersResponse,
  MarketOverviewResponse,
  RegionBreakdownResponse,
  SalaryTrendResponse,
  TopJobsResponse,
} from './dto/market.response';

@ApiBearerAuth()
@ApiTags('market')
@Controller('market')
export class MarketController {
  constructor(
    private readonly overview: GetMarketOverviewQuery,
    private readonly topJobs: GetTopJobsQuery,
    private readonly salaryTrend: GetSalaryTrendQuery,
    private readonly regionBreakdown: GetRegionsQuery,
    private readonly filters: GetMarketFiltersQuery,
    private readonly jobTree: GetJobTreeQuery,
    private readonly jobSheet: GetJobSheetQuery,
    private readonly jobseekers: GetJobseekersQuery,
    private readonly jobProfile: GetJobProfileQuery,
    private readonly jobBridges: GetJobBridgesQuery,
    private readonly history: GetMarketHistoryQuery,
    private readonly hiringCompanies: GetHiringCompaniesQuery,
    private readonly jobAccess: GetJobAccessQuery,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Chiffres clés : offres ouvertes, nouvelles, fermées, salaire médian, contrats' })
  @ApiResponse({ status: 200, type: MarketOverviewResponse })
  getOverview(@Query() query: MarketScopeQueryDto): Promise<MarketOverviewResponse> {
    return this.overview.execute(query);
  }

  @Get('jobs')
  @ApiOperation({ summary: 'Métiers qui recrutent, par offres ouvertes' })
  @ApiResponse({ status: 200, type: TopJobsResponse })
  getTopJobs(@Query() query: TopJobsQueryDto): Promise<TopJobsResponse> {
    return this.topJobs.execute(query);
  }

  @Get('salary-trend')
  @ApiOperation({ summary: 'Salaire médian par mois de publication, sur 12 mois' })
  @ApiResponse({ status: 200, type: SalaryTrendResponse })
  getSalaryTrend(@Query() query: MarketScopeQueryDto): Promise<SalaryTrendResponse> {
    return this.salaryTrend.execute(query);
  }

  @Get('regions')
  @ApiOperation({ summary: 'Offres ouvertes et salaire médian par région' })
  @ApiResponse({ status: 200, type: RegionBreakdownResponse })
  getRegions(@Query() query: RegionsQueryDto): Promise<RegionBreakdownResponse> {
    return this.regionBreakdown.execute(query);
  }

  @Get('filters')
  @ApiOperation({ summary: 'Valeurs des filtres (régions, contrats, paliers de salaire) et date des données' })
  @ApiResponse({ status: 200, type: MarketFiltersResponse })
  getFilters(): Promise<MarketFiltersResponse> {
    return this.filters.execute();
  }

  @Get('job-tree')
  @ApiOperation({
    summary: 'Métiers ayant des offres ouvertes : grands domaines > domaines > métiers, avec effectifs',
  })
  @ApiResponse({ status: 200, type: JobTreeResponse })
  getJobTree(): Promise<JobTreeResponse> {
    return this.jobTree.execute();
  }

  @Get('job-sheet')
  @ApiOperation({ summary: 'Fiche ROME 4.0 d’un métier : définition, accès, compétences, contextes de travail' })
  @ApiResponse({ status: 200, type: JobSheetResultResponse })
  getJobSheet(@Query() query: JobSheetQueryDto): Promise<JobSheetResultResponse> {
    return this.jobSheet.execute(query);
  }

  @Get('jobseekers')
  @ApiOperation({
    summary: 'Offres et demandeurs d’emploi d’un métier par département, au dernier trimestre publié par France Travail',
  })
  @ApiResponse({ status: 200, type: JobseekersBreakdownResponse })
  getJobseekers(@Query() query: JobSheetQueryDto): Promise<JobseekersBreakdownResponse> {
    return this.jobseekers.execute(query);
  }

  @Get('job-profile')
  @ApiOperation({
    summary:
      'Ce que demandent les offres ouvertes d’un métier : compétences, qualités, permis, langues, expérience, horaires ; tendance sur 90 jours',
  })
  @ApiResponse({ status: 200, type: JobProfileResponse })
  getJobProfile(@Query() query: JobSheetQueryDto): Promise<JobProfileResponse> {
    return this.jobProfile.execute(query);
  }

  @Get('job-bridges')
  @ApiOperation({
    summary:
      'Passerelles de reconversion : métiers dont la fiche ROME partage le plus de compétences, avec leurs offres, salaire et demandeurs par offre',
  })
  @ApiResponse({ status: 200, type: JobBridgesResponse })
  getJobBridges(@Query() query: JobInDepartementQueryDto): Promise<JobBridgesResponse> {
    return this.jobBridges.execute(query);
  }

  @Get('history')
  @ApiOperation({
    summary:
      'Le marché d’un métier depuis 2021 selon France Travail : offres enregistrées et demandeurs d’emploi par trimestre, France (départements collectés) ou un département',
  })
  @ApiResponse({ status: 200, type: MarketHistoryResponse })
  getHistory(@Query() query: JobInDepartementQueryDto): Promise<MarketHistoryResponse> {
    return this.history.execute(query);
  }

  @Get('hiring-companies')
  @ApiOperation({
    summary:
      'Le marché caché d’un métier : entreprises susceptibles de recruter dans les 6 mois selon La Bonne Boite, et employeurs qui publient chez nous, par département',
  })
  @ApiResponse({ status: 200, type: HiringCompaniesResponse })
  getHiringCompanies(@Query() query: JobSheetQueryDto): Promise<HiringCompaniesResponse> {
    return this.hiringCompanies.execute(query);
  }

  @Get('job-access')
  @ApiOperation({
    summary:
      'Chances de retour à l’emploi : part des demandeurs (A, B) de ce métier revenus à l’emploi dans les 6 mois, par département, selon France Travail',
  })
  @ApiResponse({ status: 200, type: JobAccessResponse })
  getJobAccess(@Query() query: JobSheetQueryDto): Promise<JobAccessResponse> {
    return this.jobAccess.execute(query);
  }
}
