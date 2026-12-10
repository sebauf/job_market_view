import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { authAs, closeApp, createTestApp, jsonOf } from 'src/testing/http';
import { DailyStatsReadModel } from '../application/ports/daily-stats.read-model';
import { GetDailyHistoryQuery } from '../application/queries/get-daily-history.query';
import { GetDailyJobsQuery } from '../application/queries/get-daily-jobs.query';
import { GetDailySnapshotQuery } from '../application/queries/get-daily-snapshot.query';
import { GetDepartementsQuery } from '../application/queries/get-departements.query';
import { dailyRow, FakeDailyStatsReadModel } from '../testing/daily-stats.fakes';
import { DailyStatsController } from './daily-stats.controller';

describe('Photographie quotidienne — API', () => {
  let app: NestFastifyApplication;

  beforeEach(async () => {
    app = await createTestApp({
      controllers: [DailyStatsController],
      providers: [
        GetDailySnapshotQuery,
        GetDepartementsQuery,
        GetDailyJobsQuery,
        GetDailyHistoryQuery,
        {
          provide: DailyStatsReadModel,
          useValue: new FakeDailyStatsReadModel([
            { ...dailyRow({ departementCode: '69', departementName: 'Rhône' }), level: 'departement' },
          ]),
        },
      ],
    });
  });

  afterEach(() => closeApp(app));

  it.each(['snapshot', 'departements', 'jobs', 'history'])('exige un jeton sur /market/daily/%s', async (path) => {
    expect((await app.inject({ method: 'GET', url: `/api/v1/market/daily/${path}` })).statusCode).toBe(401);
  });

  it('renvoie les chiffres du jour d’un département', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/market/daily/snapshot?departement=69', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ departementName: string; figures: { openOffers: number } }>(response)).toMatchObject({
      departementName: 'Rhône',
      figures: { openOffers: 100 },
    });
  });

  it('refuse un code de département mal formé avec un code stable', async () => {
    const bad = await app.inject({ method: 'GET', url: '/api/v1/market/daily/snapshot?departement=999', headers: authAs() });

    expect(bad.statusCode).toBe(400);
    expect(jsonOf<{ code: string }>(bad).code).toBe('INVALID_DEPARTEMENT_CODE');
  });
});
