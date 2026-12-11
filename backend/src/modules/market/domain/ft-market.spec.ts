import { jobseekersPerOffer, latestPeriod, MIN_OFFERS_FOR_RATIO, periodLabel } from './ft-market';

describe('Marché du travail — règles', () => {
  it('calcule les demandeurs par offre au-delà du seuil', () => {
    expect(jobseekersPerOffer(40, 370)).toBeCloseTo(9.25);
    expect(jobseekersPerOffer(MIN_OFFERS_FOR_RATIO, 30)).toBe(1);
  });

  it('ne publie pas de ratio sous le seuil ou sans valeur', () => {
    expect(jobseekersPerOffer(MIN_OFFERS_FOR_RATIO - 10, 370)).toBeNull();
    expect(jobseekersPerOffer(0, 0)).toBeNull();
    expect(jobseekersPerOffer(null, 370)).toBeNull();
    expect(jobseekersPerOffer(100, null)).toBeNull();
  });

  it('retient le trimestre le plus récent', () => {
    expect(latestPeriod(['2025T4', null, '2026T2', '2026T1', 'xx'])).toBe('2026T2');
    expect(latestPeriod([null])).toBeNull();
  });

  it('nomme un trimestre', () => {
    expect(periodLabel('2026T1')).toBe('1er trimestre 2026');
    expect(periodLabel('2026T2')).toBe('2e trimestre 2026');
  });
});
