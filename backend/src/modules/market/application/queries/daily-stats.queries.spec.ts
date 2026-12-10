import { MIN_SALARY_SAMPLE } from '../../domain/salary-policy';
import { dailyRow, FakeDailyStatsReadModel, LATEST_DATE } from '../../testing/daily-stats.fakes';
import { NO_DEPARTEMENT_LABEL, NO_ROME_LABEL } from './daily-stats.views';
import { GetDailyHistoryQuery } from './get-daily-history.query';
import { GetDailyJobsQuery } from './get-daily-jobs.query';
import { GetDailySnapshotQuery } from './get-daily-snapshot.query';
import { GetDepartementsQuery } from './get-departements.query';

const rhone = dailyRow({ departementCode: '69', departementName: 'Rhône', openOffers: 300 });
const paris = dailyRow({ departementCode: '75', departementName: 'Paris', openOffers: 900 });
const inconnu = dailyRow({ departementCode: 'unknown', departementName: null, openOffers: 50 });

describe('GetDailySnapshotQuery', () => {
  it('lit la case du métier dans le département, pour la dernière photographie', async () => {
    const row = dailyRow({ romeCode: 'K2304', romeLabel: 'Agent de tri', departementCode: '69', departementName: 'Rhône' });
    const stats = new FakeDailyStatsReadModel([{ ...row, level: 'rome_departement' }]);

    const snapshot = await new GetDailySnapshotQuery(stats).execute({ rome: 'k2304', departement: '69' });

    expect(snapshot).toMatchObject({
      date: LATEST_DATE,
      asOf: '2026-12-10T01:30:00.000Z',
      scanComplete: true,
      romeCode: 'K2304',
      romeLabel: 'Agent de tri',
      departementName: 'Rhône',
      figures: { openOffers: 100, newOffers: 10, closedOffers: 8, age: { median: 12.5, over30DaysShare: 0.25 } },
    });
    expect(stats.calls).toEqual([{ method: 'row', args: ['K2304|69', LATEST_DATE] }]);
  });

  it('masque médiane et quartiles des salaires sous l’effectif minimal, jamais l’ancienneté', async () => {
    const row = dailyRow({
      salary: { sampleSize: MIN_SALARY_SAMPLE - 1, median: 30_000, q1: 25_000, q3: 35_000 },
      age: { sampleSize: 3, median: 5, q1: 2, q3: 9, over30DaysShare: 0 },
    });
    const stats = new FakeDailyStatsReadModel([{ ...row, level: 'national' }]);

    const { figures } = await new GetDailySnapshotQuery(stats).execute({});

    expect(figures?.salary).toEqual({
      sampleSize: MIN_SALARY_SAMPLE - 1,
      median: null,
      q1: null,
      q3: null,
      minSampleSize: MIN_SALARY_SAMPLE,
    });
    expect(figures?.age.median).toBe(5);
  });

  it('répond sans chiffres avant la première photographie', async () => {
    const snapshot = await new GetDailySnapshotQuery(new FakeDailyStatsReadModel([], null)).execute({});

    expect(snapshot).toMatchObject({ date: null, asOf: null, scanComplete: null, figures: null });
  });

  it('refuse un code de département mal formé', async () => {
    await expect(new GetDailySnapshotQuery(new FakeDailyStatsReadModel()).execute({ departement: '6' })).rejects.toThrow(
      /Code de département invalide/,
    );
  });
});

describe('GetDepartementsQuery', () => {
  it('classe les départements par offres ouvertes et nomme la case sans département', async () => {
    const stats = new FakeDailyStatsReadModel([rhone, paris, inconnu].map((row) => ({ ...row, level: 'departement' })));

    const breakdown = await new GetDepartementsQuery(stats).execute({});

    expect(breakdown.departements.map((d) => [d.departementCode, d.departementName])).toEqual([
      ['75', 'Paris'],
      ['69', 'Rhône'],
      ['unknown', NO_DEPARTEMENT_LABEL],
    ]);
  });

  it('lit le croisement métier × département quand un métier est donné', async () => {
    const stats = new FakeDailyStatsReadModel([{ ...rhone, romeCode: 'K2304', level: 'rome_departement' }]);

    const breakdown = await new GetDepartementsQuery(stats).execute({ rome: 'K2304' });

    expect(breakdown.romeCode).toBe('K2304');
    expect(breakdown.departements).toHaveLength(1);
    expect(stats.calls).toEqual([{ method: 'departements', args: ['K2304', LATEST_DATE] }]);
  });
});

describe('GetDailyJobsQuery', () => {
  const jobs = [
    dailyRow({ romeCode: 'K2304', romeLabel: 'Agent de tri', departementCode: '69', openOffers: 20 }),
    dailyRow({ romeCode: 'D1102', romeLabel: 'Boulanger', departementCode: '69', openOffers: 40 }),
    dailyRow({ romeCode: 'unknown', romeLabel: null, departementCode: '69', openOffers: 5 }),
  ].map((row) => ({ ...row, level: 'rome_departement' }));

  it('classe les métiers d’un département et applique la limite', async () => {
    const result = await new GetDailyJobsQuery(new FakeDailyStatsReadModel(jobs)).execute({ departement: '69', limit: '2' });

    expect(result.totalJobs).toBe(3);
    expect(result.jobs.map((job) => job.romeCode)).toEqual(['D1102', 'K2304']);
  });

  it('nomme la case sans code ROME', async () => {
    const result = await new GetDailyJobsQuery(new FakeDailyStatsReadModel(jobs)).execute({ departement: '69' });

    expect(result.jobs.at(-1)?.romeLabel).toBe(NO_ROME_LABEL);
  });
});

describe('GetDailyHistoryQuery', () => {
  it('lit les jours de la fenêtre, du plus ancien au plus récent', async () => {
    const stats = new FakeDailyStatsReadModel(
      ['2026-12-10', '2026-12-08', '2026-12-01'].map((date) => ({ ...dailyRow({ date }), level: 'national' })),
    );

    const history = await new GetDailyHistoryQuery(stats).execute({ days: '7' });

    expect(history.days).toBe(7);
    expect(history.points.map((point) => point.date)).toEqual(['2026-12-08', '2026-12-10']);
    expect(stats.calls).toEqual([{ method: 'history', args: ['*|*', '2026-12-04'] }]);
  });

  it('refuse une profondeur hors bornes', async () => {
    await expect(new GetDailyHistoryQuery(new FakeDailyStatsReadModel()).execute({ days: '0' })).rejects.toThrow(
      /days doit être un entier/,
    );
  });
});
