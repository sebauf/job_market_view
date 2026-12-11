import { FtMarketPoint, pendingPeriod, relativeChange, shiftPeriod, sumSeries, yearOverYear } from './ft-market-history';

function point(period: string, overrides: Partial<FtMarketPoint> = {}): FtMarketPoint {
  return { period, offersAll: 100, offersFt: 40, offersAll12m: 400, jobseekersAbc: 300, jobseekersA: 200, ...overrides };
}

describe('sumSeries', () => {
  it('additionne les départements trimestre par trimestre, du plus ancien au plus récent', () => {
    const totals = sumSeries([
      { departementCode: '75', departementName: 'Paris', points: [point('2026T1'), point('2025T4')] },
      { departementCode: '69', departementName: 'Rhône', points: [point('2026T1', { offersAll: 50, jobseekersAbc: null })] },
    ]);
    expect(totals.map((total) => total.period)).toEqual(['2025T4', '2026T1']);
    expect(totals[1]).toMatchObject({ offersAll: 150, jobseekersAbc: 300, departements: 2, jobseekersPerOffer: 2 });
  });

  it('ne publie pas le ratio sous 30 offres et ignore les périodes illisibles', () => {
    const totals = sumSeries([{ departementCode: '75', departementName: null, points: [point('2026T1', { offersAll: 20 }), point('2026')] }]);
    expect(totals).toHaveLength(1);
    expect(totals[0].jobseekersPerOffer).toBeNull();
  });
});

describe('pendingPeriod', () => {
  const series = (departementCode: string, periods: string[]) => ({
    departementCode,
    departementName: null,
    points: periods.map((period) => point(period)),
  });

  it('repère un dernier trimestre que la plupart des départements n’ont pas encore', () => {
    expect(pendingPeriod([series('75', ['2026T1', '2026T2']), series('69', ['2026T1'])])).toBe('2026T2');
  });

  it('ignore un département dont la série s’arrête plus tôt', () => {
    expect(pendingPeriod([series('75', ['2026T1', '2026T2']), series('13', ['2025T3'])])).toBeNull();
  });

  it('tolère quelques départements en retard', () => {
    const upToDate = Array.from({ length: 20 }, (_, index) => series(String(10 + index), ['2026T1', '2026T2']));
    expect(pendingPeriod([...upToDate, series('69', ['2026T1'])])).toBeNull();
    expect(pendingPeriod([])).toBeNull();
  });
});

describe('yearOverYear', () => {
  it('compare au même trimestre un an plus tôt', () => {
    const totals = sumSeries([
      { departementCode: '75', departementName: null, points: [point('2025T2', { offersAll12m: 400 }), point('2025T3'), point('2026T2', { offersAll12m: 500, jobseekersAbc: 240 })] },
    ]);
    expect(yearOverYear(totals)).toEqual({ previousPeriod: '2025T2', offersAll12m: 0.25, jobseekersAbc: -0.2 });
  });

  it('rend null sans point de comparaison', () => {
    expect(yearOverYear(sumSeries([{ departementCode: '75', departementName: null, points: [point('2026T2')] }]))).toBeNull();
    expect(yearOverYear([])).toBeNull();
  });
});

describe('shiftPeriod et relativeChange', () => {
  it('décale d’un an en traversant les années', () => {
    expect(shiftPeriod('2026T1', -4)).toBe('2025T1');
    expect(shiftPeriod('2026T1', -1)).toBe('2025T4');
    expect(shiftPeriod('2025T4', 1)).toBe('2026T1');
  });

  it('ne divise pas par zéro', () => {
    expect(relativeChange(10, 0)).toBeNull();
    expect(relativeChange(110, 100)).toBeCloseTo(0.1);
  });
});
