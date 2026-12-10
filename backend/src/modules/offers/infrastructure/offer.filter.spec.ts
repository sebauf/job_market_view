import { OfferSearch } from '../domain/offer-search';
import { offerSearchFilter } from './offer.filter';

const EXPLOITABLE_SALARY = {
  'normalized.salary.status': 'parsed',
  'normalized.salary.currency': 'EUR',
  'normalized.salary.basis': 'gross',
  'normalized.salary.flags': { $nin: ['min_above_max', 'below_minimum_wage', 'implausibly_high'] },
};

describe('offerSearchFilter', () => {
  it('ne cherche que dans les offres ouvertes', () => {
    expect(offerSearchFilter(OfferSearch.create({}))).toEqual({ status: 'open' });
  });

  it('combine texte et filtres', () => {
    expect(
      offerSearchFilter(OfferSearch.create({ q: 'boulanger', rome: 'D1102', region: '53', contract: 'cdd' })),
    ).toEqual({
      status: 'open',
      $text: { $search: 'boulanger' },
      'payload.romeCode': { $in: ['D1102'] },
      'normalized.location.regionCode': '53',
      'normalized.contract.category': 'cdd',
    });
  });

  it('cherche un domaine ou un grand domaine par préfixe, un métier à l’égalité', () => {
    expect(offerSearchFilter(OfferSearch.create({ rome: 'K23,M1805,H' }))['payload.romeCode']).toEqual({
      $in: [/^K23/, 'M1805', /^H/],
    });
  });

  it('garde les offres dont la fourchette chevauche celle demandée', () => {
    expect(offerSearchFilter(OfferSearch.create({ salaryMin: '30000', salaryMax: '40000' }))).toEqual({
      status: 'open',
      ...EXPLOITABLE_SALARY,
      'normalized.salary.fullTimeAnnualMin': { $type: 'number', $lte: 40000 },
      'normalized.salary.fullTimeAnnualMax': { $gte: 30000 },
    });
  });

  it('un minimum seul n’impose pas de plafond, mais exige un salaire exploitable', () => {
    expect(offerSearchFilter(OfferSearch.create({ salaryMin: '30000' }))).toEqual({
      status: 'open',
      ...EXPLOITABLE_SALARY,
      'normalized.salary.fullTimeAnnualMin': { $type: 'number' },
      'normalized.salary.fullTimeAnnualMax': { $gte: 30000 },
    });
  });
});
