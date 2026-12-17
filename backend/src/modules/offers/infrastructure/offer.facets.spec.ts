import { OfferSearch } from '../domain/offer-search';
import { countByPipeline, salaryStepsPipeline, stepKey, toStepCounts, toValueCounts } from './offer.facets';

describe('comptes par choix de filtre', () => {
  const search = OfferSearch.create({ rome: 'K23', region: '53', contract: 'cdi', salaryMin: '30000', salaryMax: '45000' });

  it('compte les métiers sans les métiers cochés, sous les autres filtres', () => {
    const [match, group] = countByPipeline(search, 'rome');

    expect(match.$match).not.toHaveProperty(['payload.romeCode']);
    expect(match.$match).toMatchObject({
      status: 'open',
      'normalized.location.regionCode': '53',
      'normalized.contract.category': 'cdi',
      'normalized.comparableSalary.max': { $gte: 30000 },
    });
    expect(group).toEqual({ $group: { _id: '$payload.romeCode', count: { $sum: 1 } } });
  });

  it('compte les sources sans la source choisie ; une offre sans source est de France Travail', () => {
    const [match, group] = countByPipeline(OfferSearch.create({ source: 'adzuna', region: '53' }), 'source');

    expect(match.$match).not.toHaveProperty('source');
    expect(match.$match).toMatchObject({ 'normalized.location.regionCode': '53' });
    expect(group).toEqual({ $group: { _id: { $ifNull: ['$source', 'france_travail'] }, count: { $sum: 1 } } });
  });

  it('compte les régions sans la région choisie', () => {
    const [match] = countByPipeline(search, 'region');

    expect(match.$match).not.toHaveProperty(['normalized.location.regionCode']);
    expect(match.$match['payload.romeCode']).toEqual({ $in: [/^K23/] });
  });

  it('compte les paliers du minimum sous le maximum choisi', () => {
    const [match, group] = salaryStepsPipeline(search, 'salaryMin', [20000, 30000]);

    expect(match.$match).toMatchObject({ 'normalized.comparableSalary.min': { $lte: 45000 } });
    expect(match.$match).not.toHaveProperty(['normalized.comparableSalary.max']);
    expect(group.$group[stepKey(30000)]).toEqual({
      $sum: { $cond: [{ $gte: ['$normalized.comparableSalary.max', 30000] }, 1, 0] },
    });
  });

  it('exige un salaire numérique pour les paliers du maximum (null est inférieur à tout nombre)', () => {
    const [, group] = salaryStepsPipeline(search, 'salaryMax', [40000]);

    expect(JSON.stringify(group.$group[stepKey(40000)])).toContain('$isNumber');
  });

  it('lit les effectifs : total compris les offres sans valeur, valeurs triées', () => {
    expect(
      toValueCounts([
        { _id: 'K2304', count: 5 },
        { _id: null, count: 2 },
        { _id: 'D1102', count: 3 },
      ]),
    ).toEqual({ all: 10, values: [{ value: 'D1102', count: 3 }, { value: 'K2304', count: 5 }] });
  });

  it('lit les paliers, à zéro quand aucune offre ne correspond', () => {
    expect(toStepCounts({ all: 7, s20000: 6 }, [20000, 30000])).toEqual({
      all: 7,
      steps: [{ step: 20000, count: 6 }, { step: 30000, count: 0 }],
    });
    expect(toStepCounts(undefined, [20000])).toEqual({ all: 0, steps: [{ step: 20000, count: 0 }] });
  });
});
