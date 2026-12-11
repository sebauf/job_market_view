import { defaultMarketData, FakeMarketReadModel, ftMarketCouple, m1805Sheet } from '../../testing/fakes';
import { dailyRow, FakeDailyStatsReadModel } from '../../testing/daily-stats.fakes';
import { GetJobBridgesQuery, jobFigures } from './get-job-bridges.query';

const SKILLS = ['Concevoir une application web', 'Rédiger des tests', 'Documenter le code', 'Déployer'];

function marketWithBridge() {
  const data = defaultMarketData();
  data.jobSheets = [
    { ...m1805Sheet(), keySkills: SKILLS.map((label) => ({ kind: null, label })) },
    {
      ...m1805Sheet(),
      code: 'M1806',
      label: 'Conseil en systèmes d’information',
      regulated: true,
      keySkills: [...SKILLS.slice(0, 3), 'Animer un atelier'].map((label) => ({ kind: null, label })),
    },
    { ...m1805Sheet(), code: 'M1807', label: 'Pas encore détaillé', detailsSeenAt: null },
  ];
  data.ftMarket = [
    ftMarketCouple(),
    ftMarketCouple({ romeCode: 'M1806', offersAll: 100, jobseekersAbc: 50 }),
    ftMarketCouple({ romeCode: 'M1806', departementCode: '69', offersAll: 10, jobseekersAbc: 500 }),
  ];
  return new FakeMarketReadModel(data);
}

function daily() {
  return new FakeDailyStatsReadModel([
    { ...dailyRow({ romeCode: 'M1805', openOffers: 300, salary: { sampleSize: 100, median: 40_000, q1: null, q3: null } }), level: 'rome' },
    { ...dailyRow({ romeCode: 'M1806', openOffers: 120, salary: { sampleSize: 50, median: 45_500, q1: null, q3: null } }), level: 'rome' },
  ]);
}

describe('GetJobBridgesQuery', () => {
  it('rend les métiers proches avec leurs chiffres France entière', async () => {
    const view = await new GetJobBridgesQuery(marketWithBridge(), daily()).execute({ rome: 'm1805' });

    expect(view).toMatchObject({
      romeCode: 'M1805',
      departementCode: null,
      date: '2026-12-10',
      detailed: true,
      source: { openOffers: 300, salaryMedian: 40_000 },
    });
    expect(view.bridges).toHaveLength(1);
    expect(view.bridges[0]).toMatchObject({
      romeCode: 'M1806',
      regulated: true,
      similarity: 0.6,
      sharedSkills: SKILLS.slice(0, 3),
      openOffers: 120,
      salaryMedian: 45_500,
      salaryGap: 5_500,
      jobseekersPerOffer: 550 / 110,
    });
  });

  it('rend une liste vide tant que la fiche du métier n’est pas détaillée', async () => {
    const view = await new GetJobBridgesQuery(marketWithBridge(), daily()).execute({ rome: 'M1807' });
    expect(view).toMatchObject({ detailed: false, bridges: [] });
  });

  it('valide le département', async () => {
    await expect(new GetJobBridgesQuery(marketWithBridge(), daily()).execute({ rome: 'M1805', departement: 'xx' })).rejects.toThrow();
  });
});

describe('jobFigures', () => {
  it('ne garde que le département demandé et le dernier trimestre', () => {
    const couples = [
      ftMarketCouple({ offersAll: 40, jobseekersAbc: 80 }),
      ftMarketCouple({ departementCode: '69', offersAll: 40, jobseekersAbc: 400 }),
      ftMarketCouple({ period: '2026T1', offersAll: 999, jobseekersAbc: 1 }),
    ];
    expect(jobFigures(null, couples, '75')).toEqual({ openOffers: 0, salaryMedian: null, jobseekersPerOffer: 2 });
    expect(jobFigures(null, [], null).jobseekersPerOffer).toBeNull();
  });
});
