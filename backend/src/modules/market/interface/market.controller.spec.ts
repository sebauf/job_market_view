import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { CLOCK } from 'src/shared/infrastructure/clock/clock';
import { authAs, closeApp, createTestApp, jsonOf } from 'src/testing/http';
import { MarketReadModel } from '../application/ports/market.read-model';
import { GetJobTreeQuery } from '../application/queries/get-job-tree.query';
import { GetMarketFiltersQuery } from '../application/queries/get-market-filters.query';
import { GetMarketOverviewQuery } from '../application/queries/get-market-overview.query';
import { GetRegionsQuery } from '../application/queries/get-regions.query';
import { GetSalaryTrendQuery } from '../application/queries/get-salary-trend.query';
import { GetTopJobsQuery } from '../application/queries/get-top-jobs.query';
import { FakeMarketReadModel } from '../testing/fakes';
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
        { provide: CLOCK, useValue: () => new Date('2026-12-09T12:00:00Z') },
        { provide: MarketReadModel, useValue: new FakeMarketReadModel() },
      ],
    });
  });

  afterEach(() => closeApp(app));

  it.each(['overview', 'jobs', 'salary-trend', 'regions', 'filters', 'job-tree'])('exige un jeton sur /market/%s', async (path) => {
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
});
