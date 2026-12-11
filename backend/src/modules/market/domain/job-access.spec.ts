import { cohortSize, MIN_COHORT, pooledRate, publishableRate } from './job-access';

describe('accès à l’emploi', () => {
  it('estime les demandeurs de départ par retours ÷ taux', () => {
    expect(cohortSize({ count: 50, rate: 25 })).toBe(200);
    expect(cohortSize({ count: 50, rate: 0 })).toBeNull();
    expect(cohortSize({ count: null, rate: 25 })).toBeNull();
  });

  it('masque un taux sous 30 demandeurs estimés', () => {
    expect(publishableRate({ count: 10, rate: 50 })).toBeNull();
    expect(publishableRate({ count: MIN_COHORT / 2, rate: 50 })).toBe(50);
  });

  it('pondère les départements par leurs demandeurs', () => {
    expect(pooledRate([{ count: 50, rate: 50 }, { count: 30, rate: 10 }])).toBeCloseTo((80 * 100) / 400);
    expect(pooledRate([{ count: 5, rate: 50 }])).toBeNull();
    expect(pooledRate([])).toBeNull();
  });
});
