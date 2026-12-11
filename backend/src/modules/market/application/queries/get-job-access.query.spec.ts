import { defaultMarketData, FakeMarketReadModel, jobAccessCouple } from '../../testing/fakes';
import { accessPeriodLabel, GetJobAccessQuery } from './get-job-access.query';

describe('GetJobAccessQuery', () => {
  it('trie les départements par taux, pondère le total et met « plus d’un mois » en tête', async () => {
    const view = await new GetJobAccessQuery(new FakeMarketReadModel()).execute({ rome: 'm1805' });

    expect(view.departements.map((row) => [row.departementCode, row.rate])).toEqual([
      ['69', 60],
      ['75', 40],
    ]);
    expect(view.durations[0]).toMatchObject({ code: 'SUP1M', count: 150, rate: (150 * 100) / (300 + 50) });
    expect(view.durations[1]).toMatchObject({ code: 'DURABLE', count: 60, rate: 20 });
    expect(view).toMatchObject({ period: '2025T4', periodLabel: '4e trimestre 2025', minCohort: 30, mainDuration: 'SUP1M' });
  });

  it('écarte les couples d’une période plus ancienne et masque les petits effectifs', async () => {
    const data = defaultMarketData();
    data.jobAccess.push(jobAccessCouple({ departementCode: '13', period: '2025T3' }));
    data.jobAccess.push(
      jobAccessCouple({ departementCode: '48', durations: [{ code: 'SUP1M', label: null, count: 5, rate: 50 }] }),
    );

    const view = await new GetJobAccessQuery(new FakeMarketReadModel(data)).execute({ rome: 'M1805' });

    expect(view.departements.map((row) => row.departementCode)).toEqual(['69', '75', '48']);
    expect(view.departements[2].rate).toBeNull();
  });

  it('rend une vue vide sans données', async () => {
    const view = await new GetJobAccessQuery(new FakeMarketReadModel()).execute({ rome: 'D1102' });

    expect(view).toMatchObject({ period: null, periodLabel: null, durations: [], departements: [] });
  });

  it('nomme une période annuelle', () => {
    expect(accessPeriodLabel('2025')).toBe('année 2025');
  });
});
