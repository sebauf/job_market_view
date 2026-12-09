import { MarketScope } from './market-scope';
import { DEFAULT_TOP_JOBS, parseTopJobsLimit, recentWindowStart, trendMonths } from './market-windows';
import { MIN_SALARY_SAMPLE, publishableMedian } from './salary-policy';

describe('publishableMedian', () => {
  it('masque la médiane sous l’effectif minimal', () => {
    expect(publishableMedian(32_000, MIN_SALARY_SAMPLE - 1)).toBeNull();
  });

  it('publie la médiane arrondie à l’euro à partir de l’effectif minimal', () => {
    expect(publishableMedian(32_000.6, MIN_SALARY_SAMPLE)).toBe(32_001);
  });

  it('reste nulle sans aucun salaire exploitable', () => {
    expect(publishableMedian(null, 500)).toBeNull();
  });
});

describe('fenêtres de temps', () => {
  it('commence la fenêtre récente 7 jours avant', () => {
    expect(recentWindowStart(new Date('2026-12-09T12:00:00Z')).toISOString()).toBe('2026-12-02T12:00:00.000Z');
  });

  it('liste les 12 derniers mois, du plus ancien au mois en cours, à cheval sur deux années', () => {
    const months = trendMonths(new Date('2026-03-31T23:00:00Z'));

    expect(months).toHaveLength(12);
    expect(months[0]).toBe('2025-04');
    expect(months[11]).toBe('2026-03');
  });

  it('borne le nombre de métiers demandés', () => {
    expect(parseTopJobsLimit(undefined)).toBe(DEFAULT_TOP_JOBS);
    expect(parseTopJobsLimit('5')).toBe(5);
    expect(() => parseTopJobsLimit('0')).toThrow(/limit/);
    expect(() => parseTopJobsLimit('101')).toThrow(/limit/);
  });
});

describe('MarketScope', () => {
  it('donne une clé de cache distincte par périmètre', () => {
    expect(MarketScope.all().key).toBe('*|*');
    expect(MarketScope.create({ rome: 'k2304', region: '' }).key).toBe('K2304|*');
    expect(MarketScope.create({ region: '84' }).key).toBe('*|84');
  });
});
