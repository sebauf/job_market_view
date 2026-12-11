import { defaultMarketData, FakeMarketReadModel, ftMarketSeries } from '../../testing/fakes';
import { GetMarketHistoryQuery } from './get-market-history.query';

describe('GetMarketHistoryQuery', () => {
  it('additionne les départements et compare au même trimestre un an plus tôt', async () => {
    const view = await new GetMarketHistoryQuery(new FakeMarketReadModel()).execute({ rome: 'm1805' });
    expect(view.points).toHaveLength(6);
    expect(view.points.at(-1)).toMatchObject({ period: '2026T2', offersAll: 2000, jobseekersAbc: 4000, departements: 2, jobseekersPerOffer: 2 });
    expect(view.latestPeriodLabel).toBe('2e trimestre 2026');
    expect(view.yearOverYear).toEqual({ previousPeriod: '2025T2', offersAll12m: 0, jobseekersAbc: 0 });
    expect(view.pendingPeriod).toBeNull();
  });

  it('ne garde que le département demandé', async () => {
    const data = defaultMarketData();
    data.ftSeries[1].departementName = 'Rhône';
    data.ftSeries[1].points[5].offersAll = 50;
    const view = await new GetMarketHistoryQuery(new FakeMarketReadModel(data)).execute({ rome: 'M1805', departement: '69' });
    expect(view).toMatchObject({ departementCode: '69', departementName: 'Rhône' });
    expect(view.points.at(-1)?.offersAll).toBe(50);
  });

  it('tient à l’écart un trimestre encore en cours de relecture', async () => {
    const data = defaultMarketData();
    data.ftSeries.push(ftMarketSeries('13', ['2026T1']));
    data.ftSeries[0].points.push({ ...data.ftSeries[0].points[0], period: '2026T3' });
    const view = await new GetMarketHistoryQuery(new FakeMarketReadModel(data)).execute({ rome: 'M1805' });
    expect(view.latestPeriod).toBe('2026T2');
    expect(view.pendingPeriod).toBe('2026T3');
  });

  it('rend une vue vide pour un métier sans données', async () => {
    const view = await new GetMarketHistoryQuery(new FakeMarketReadModel()).execute({ rome: 'D1102' });
    expect(view).toMatchObject({ latestPeriod: null, latestPeriodLabel: null, points: [], yearOverYear: null });
  });

  it('refuse un département mal formé', async () => {
    await expect(new GetMarketHistoryQuery(new FakeMarketReadModel()).execute({ rome: 'M1805', departement: '2C' })).rejects.toThrow(
      /Code de département invalide/,
    );
  });
});
