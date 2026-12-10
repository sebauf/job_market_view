import { DailyStatsScope } from '../domain/daily-stats-scope';
import { scopeFilter, toRow } from './mongo-daily-stats.read-model';

describe('photographie quotidienne — lecture Mongo', () => {
  it.each([
    [{}, { level: 'national', romeCode: null, departementCode: null }],
    [{ rome: 'K2304' }, { level: 'rome', romeCode: 'K2304', departementCode: null }],
    [{ departement: '2a' }, { level: 'departement', romeCode: null, departementCode: '2A' }],
    [{ rome: 'K2304', departement: '69' }, { level: 'rome_departement', romeCode: 'K2304', departementCode: '69' }],
  ])('désigne une seule case pour %p', (input, expected) => {
    expect(scopeFilter(DailyStatsScope.create(input))).toEqual(expected);
  });

  it('relit un document du pipeline en tolérant les champs absents', () => {
    const row = toRow({ date: '2026-12-10', asOf: new Date('2026-12-10T01:30:00Z'), openOffers: 3, age: { median: 2 } });

    expect(row).toMatchObject({
      scanComplete: false,
      romeCode: null,
      openOffers: 3,
      newOffers: 0,
      age: { sampleSize: 0, median: 2, q1: null, over30DaysShare: null },
      salary: { sampleSize: 0, median: null },
    });
  });
});
