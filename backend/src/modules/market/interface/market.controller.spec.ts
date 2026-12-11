import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { CLOCK } from 'src/shared/infrastructure/clock/clock';
import { authAs, closeApp, createTestApp, jsonOf } from 'src/testing/http';
import { MarketReadModel } from '../application/ports/market.read-model';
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
import { FakeDailyStatsReadModel } from '../testing/daily-stats.fakes';
import { FakeMarketReadModel } from '../testing/fakes';
import { DailyStatsReadModel } from '../application/ports/daily-stats.read-model';
import { MarketController } from './market.controller';

describe('Market — API', () => {
  let app: NestFastifyApplication;

  beforeEach(async () => {
    app = await createTestApp({
      controllers: [MarketController],
      providers: [
        GetMarketOverviewQuery,
        GetTopJobsQuery,
        GetSalaryTrendQuery,
        GetRegionsQuery,
        GetMarketFiltersQuery,
        GetJobTreeQuery,
        GetJobSheetQuery,
        GetJobseekersQuery,
        GetJobProfileQuery,
        GetJobBridgesQuery,
        GetMarketHistoryQuery,
        GetHiringCompaniesQuery,
        GetJobAccessQuery,
        { provide: DailyStatsReadModel, useValue: new FakeDailyStatsReadModel() },
        { provide: CLOCK, useValue: () => new Date('2026-12-09T12:00:00Z') },
        { provide: MarketReadModel, useValue: new FakeMarketReadModel() },
      ],
    });
  });

  afterEach(() => closeApp(app));

  it.each(['overview', 'jobs', 'salary-trend', 'regions', 'filters', 'job-tree', 'job-sheet?rome=M1805', 'jobseekers?rome=M1805', 'job-profile?rome=M1805', 'job-bridges?rome=M1805', 'history?rome=M1805', 'hiring-companies?rome=M1805', 'job-access?rome=M1805'])('exige un jeton sur /market/%s', async (path) => {
    expect((await app.inject({ method: 'GET', url: `/api/v1/market/${path}` })).statusCode).toBe(401);
  });

  it('renvoie les chiffres clés', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/overview?region=84', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ regionCode: string; openOffers: number }>(response)).toMatchObject({
      regionCode: '84',
      openOffers: 200,
    });
  });

  it('refuse un code ROME mal formé avec un code stable', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/salary-trend?rome=xx', headers: authAs() });

    expect(response.statusCode).toBe(400);
    expect(jsonOf<{ code: string }>(response).code).toBe('INVALID_ROME_CODE');
  });

  it('refuse une limite hors bornes', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/jobs?limit=1000', headers: authAs() });

    expect(response.statusCode).toBe(400);
    expect(jsonOf<{ code: string }>(response).code).toBe('INVALID_MARKET_PARAMETER');
  });

  it('refuse un paramètre inconnu', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/regions?region=84', headers: authAs() });

    expect(response.statusCode).toBe(400);
  });

  it('renvoie l’arbre des métiers', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/job-tree', headers: authAs() });

    expect(response.statusCode).toBe(200);
    const tree = jsonOf<{ grandDomains: { code: string; openOffers: number }[] }>(response);
    expect(tree.grandDomains.map((grand) => [grand.code, grand.openOffers])).toEqual([
      ['D', 20],
      ['K', 80],
    ]);
  });

  it('renvoie la fiche ROME d’un métier', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/job-sheet?rome=m1805', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ romeCode: string; sheet: { label: string; detailed: boolean } }>(response)).toMatchObject({
      romeCode: 'M1805',
      sheet: { label: 'Développeur / Développeuse informatique', detailed: true },
    });
  });

  it('renvoie une fiche nulle pour un métier absent du référentiel', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/job-sheet?rome=K2304', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ sheet: unknown }>(response).sheet).toBeNull();
  });

  it('exige un code ROME bien formé pour la fiche', async () => {
    const missing = await app.inject({ method: 'GET', url: '/api/v1/market/job-sheet', headers: authAs() });
    const invalid = await app.inject({ method: 'GET', url: '/api/v1/market/job-sheet?rome=xx', headers: authAs() });

    expect(missing.statusCode).toBe(400);
    expect(jsonOf<{ code: string }>(invalid).code).toBe('INVALID_ROME_CODE');
  });

  it('renvoie offres et demandeurs par département', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/jobseekers?rome=M1805', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ period: string; departements: unknown[] }>(response)).toMatchObject({ period: '2026T2' });
  });

  it('renvoie le profil des offres d’un métier', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/job-profile?rome=m1805', headers: authAs() });

    expect(response.statusCode).toBe(200);
    const body = jsonOf<{ romeCode: string; date: string; kinds: { kind: string; items: { label: string }[] }[] }>(response);
    expect(body).toMatchObject({ romeCode: 'M1805', date: '2026-12-11' });
    expect(body.kinds[0]).toMatchObject({ kind: 'skills', items: [{ label: 'Concevoir une application web' }, { label: 'Rédiger des tests' }] });
  });

  it('renvoie les passerelles d’un métier', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/job-bridges?rome=M1805&departement=69', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ romeCode: string; departementCode: string; detailed: boolean }>(response)).toMatchObject({
      romeCode: 'M1805',
      departementCode: '69',
      detailed: true,
    });
  });

  it('renvoie le marché du métier depuis 2021 selon France Travail', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/history?rome=M1805', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ romeCode: string; latestPeriod: string; points: unknown[] }>(response)).toMatchObject({
      romeCode: 'M1805',
      latestPeriod: '2026T2',
      points: expect.any(Array),
    });
  });

  it('renvoie les entreprises susceptibles de recruter selon La Bonne Boite', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/hiring-companies?rome=M1805', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ romeCode: string; totalCompanies: number }>(response)).toMatchObject({ romeCode: 'M1805', totalCompanies: 550 });
  });

  it('renvoie l’accès à l’emploi des demandeurs du métier', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/job-access?rome=M1805', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ romeCode: string; period: string }>(response)).toMatchObject({ romeCode: 'M1805', period: '2025T4' });
  });
});
