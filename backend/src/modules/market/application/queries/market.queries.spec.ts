import { MIN_SALARY_SAMPLE } from '../../domain/salary-policy';
import { defaultMarketData, FakeMarketReadModel, ftMarketCouple, m1805Sheet } from '../../testing/fakes';
import { GetJobSheetQuery } from './get-job-sheet.query';
import { GetJobseekersQuery } from './get-jobseekers.query';
import { GetMarketFiltersQuery } from './get-market-filters.query';
import { GetMarketOverviewQuery } from './get-market-overview.query';
import { GetRegionsQuery, NO_REGION_LABEL } from './get-regions.query';
import { GetSalaryTrendQuery } from './get-salary-trend.query';
import { GetTopJobsQuery } from './get-top-jobs.query';

const NOW = new Date('2026-12-09T12:00:00Z');
const clock = () => NOW;

describe('GetMarketOverviewQuery', () => {
  it('assemble les chiffres clés d’un périmètre', async () => {
    const market = new FakeMarketReadModel();

    const overview = await new GetMarketOverviewQuery(market, clock).execute({ rome: 'k2304', region: '84' });

    expect(overview).toMatchObject({
      dataAsOf: '2026-12-09T02:00:00.000Z',
      romeCode: 'K2304',
      romeLabel: 'Agent de tri',
      regionCode: '84',
      openOffers: 200,
      recentWindowDays: 7,
      newOffers: 40,
      closedOffers: 12,
      salary: { median: 26_500, sampleSize: 120, minSampleSize: MIN_SALARY_SAMPLE },
    });
    expect(market.calls).toContainEqual({
      method: 'countPublishedSince',
      scope: 'K2304|84',
      since: '2026-12-02T12:00:00.000Z',
    });
  });

  it('classe les contrats du plus fréquent au plus rare, avec leur part et leur libellé', async () => {
    const overview = await new GetMarketOverviewQuery(new FakeMarketReadModel(), clock).execute({});

    expect(overview.contracts).toEqual([
      { category: 'cdi', label: 'CDI', count: 150, share: 0.75 },
      { category: 'cdd', label: 'CDD', count: 50, share: 0.25 },
    ]);
  });

  it('ne divise pas par zéro sur un périmètre vide', async () => {
    const data = defaultMarketData();
    data.stock = { openOffers: 0, salary: { median: null, sampleSize: 0 }, contracts: [{ category: 'cdi', count: 0 }] };

    const overview = await new GetMarketOverviewQuery(new FakeMarketReadModel(data), clock).execute({});

    expect(overview.contracts[0].share).toBe(0);
    expect(overview.salary.median).toBeNull();
  });
});

describe('GetTopJobsQuery', () => {
  it('masque la médiane d’un métier sous l’effectif minimal', async () => {
    const result = await new GetTopJobsQuery(new FakeMarketReadModel(), clock).execute({});

    expect(result.jobs.map((job) => job.salary.median)).toEqual([23_000, null]);
    expect(result.jobs[1].salary.sampleSize).toBe(5);
  });

  it('transmet la région et la limite', async () => {
    const market = new FakeMarketReadModel();

    await new GetTopJobsQuery(market, clock).execute({ region: '11', limit: '1' });

    expect(market.calls).toContainEqual(expect.objectContaining({ method: 'topJobs', scope: '*|11', extra: 1 }));
  });
});

describe('GetSalaryTrendQuery', () => {
  it('donne toujours 12 mois, à zéro quand il n’y a pas d’offre', async () => {
    const trend = await new GetSalaryTrendQuery(new FakeMarketReadModel(), clock).execute({});

    expect(trend.points).toHaveLength(12);
    expect(trend.points[0]).toMatchObject({ month: '2026-01', offers: 0, salary: { median: null, sampleSize: 0 } });
    expect(trend.points[11]).toMatchObject({ month: '2026-12', offers: 30, salary: { median: 27_000 } });
  });

  it('signale les mois antérieurs au début de la collecte', async () => {
    const trend = await new GetSalaryTrendQuery(new FakeMarketReadModel(), clock).execute({});

    expect(trend.points.find((p) => p.month === '2026-10')?.beforeCollection).toBe(true);
    expect(trend.points.find((p) => p.month === '2026-11')?.beforeCollection).toBe(false);
  });

  it('demande les offres à partir du plus ancien mois affiché', async () => {
    const market = new FakeMarketReadModel();

    await new GetSalaryTrendQuery(market, clock).execute({ rome: 'K2304' });

    expect(market.calls).toContainEqual({ method: 'monthlySalaries', scope: 'K2304|*', extra: '2026-01' });
  });
});

describe('GetRegionsQuery', () => {
  it('classe les régions par offres ouvertes et nomme les offres sans région', async () => {
    const result = await new GetRegionsQuery(new FakeMarketReadModel()).execute({});

    expect(result.regions.map((r) => r.regionName)).toEqual([
      'Île-de-France',
      'Auvergne-Rhône-Alpes',
      NO_REGION_LABEL,
    ]);
  });
});

describe('GetMarketFiltersQuery', () => {
  it('propose les régions connues par ordre alphabétique et toutes les catégories de contrat', async () => {
    const filters = await new GetMarketFiltersQuery(new FakeMarketReadModel()).execute();

    expect(filters.regions).toEqual([
      { code: '84', name: 'Auvergne-Rhône-Alpes' },
      { code: '11', name: 'Île-de-France' },
    ]);
    expect(filters.contracts[0]).toEqual({ category: 'cdi', label: 'CDI' });
    expect(filters.dataAsOf).toBe('2026-12-09T02:00:00.000Z');
    expect(filters.salarySteps[0]).toBe(20_000);
    expect(filters.salarySteps).toEqual([...filters.salarySteps].sort((a, b) => a - b));
  });
});

describe('GetJobSheetQuery', () => {
  it('présente la fiche : compétences dédoublonnées, contextes groupés, transitions nommées', async () => {
    const result = await new GetJobSheetQuery(new FakeMarketReadModel()).execute({ rome: ' m1805 ' });

    expect(result.romeCode).toBe('M1805');
    expect(result.sheet).toMatchObject({
      detailed: true,
      skills: ['Concevoir une application web', 'Anglais technique'],
      transitions: ['Transition numérique'],
      updatedAt: '2026-12-11T02:40:00.000Z',
    });
    expect(result.sheet?.workContexts.map((group) => group.items.length)).toEqual([2, 1]);
  });

  it('signale une fiche pas encore détaillée', async () => {
    const data = defaultMarketData();
    data.jobSheets = [{ ...m1805Sheet(), keySkills: [], workContexts: [], detailsSeenAt: null }];

    const result = await new GetJobSheetQuery(new FakeMarketReadModel(data)).execute({ rome: 'M1805' });

    expect(result.sheet).toMatchObject({ detailed: false, skills: [], workContexts: [] });
  });

  it('renvoie une fiche nulle pour un code absent', async () => {
    const result = await new GetJobSheetQuery(new FakeMarketReadModel()).execute({ rome: 'K2304' });

    expect(result).toEqual({ romeCode: 'K2304', sheet: null });
  });
});

describe('GetJobseekersQuery', () => {
  it('garde le dernier trimestre, classe par demandeurs et somme les départements', async () => {
    const result = await new GetJobseekersQuery(new FakeMarketReadModel()).execute({ rome: 'm1805' });

    expect(result).toMatchObject({ romeCode: 'M1805', period: '2026T2', periodLabel: '2e trimestre 2026', minOffersForRatio: 30 });
    expect(result.departements.map((row) => row.departementCode)).toEqual(['75', '69']);
    expect(result.total).toMatchObject({ offersAll: 2460, offersFt: 40, jobseekersAbc: 570, jobseekersA: 410 });
    expect(result.total?.jobseekersPerOffer).toBeCloseTo(570 / 2460);
  });

  it('ne publie pas de ratio pour un département sous le seuil d’offres', async () => {
    const result = await new GetJobseekersQuery(new FakeMarketReadModel()).execute({ rome: 'M1805' });

    expect(result.departements.find((row) => row.departementCode === '69')?.jobseekersPerOffer).toBeNull();
    expect(result.departements.find((row) => row.departementCode === '75')?.jobseekersPerOffer).toBeCloseTo(370 / 2440);
  });

  it('compte une valeur manquante pour zéro', async () => {
    const data = defaultMarketData();
    data.ftMarket = [ftMarketCouple({ offersFt: null, jobseekersA: null })];

    const result = await new GetJobseekersQuery(new FakeMarketReadModel(data)).execute({ rome: 'M1805' });

    expect(result.total).toMatchObject({ offersFt: 0, jobseekersA: 0 });
  });

  it('rien tant que la collecte n’a pas tourné', async () => {
    const data = defaultMarketData();
    data.ftMarket = [];

    const result = await new GetJobseekersQuery(new FakeMarketReadModel(data)).execute({ rome: 'M1805' });

    expect(result).toMatchObject({ period: null, periodLabel: null, total: null, departements: [] });
  });
});
