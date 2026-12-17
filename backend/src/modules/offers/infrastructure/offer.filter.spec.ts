import { OfferSearch } from '../domain/offer-search';
import { offerSearchFilter } from './offer.filter';

describe('offerSearchFilter', () => {
  it('ne cherche que dans les offres ouvertes', () => {
    expect(offerSearchFilter(OfferSearch.create({}))).toEqual({ status: 'open' });
  });

  it('filtre par source ; France Travail retient aussi les offres sans champ source', () => {
    expect(offerSearchFilter(OfferSearch.create({ source: 'adzuna' }))).toEqual({ status: 'open', source: 'adzuna' });
    expect(offerSearchFilter(OfferSearch.create({ source: 'france_travail' }))).toEqual({
      status: 'open',
      source: { $in: ['france_travail', null] },
    });
  });

  it('refuse une source inconnue', () => {
    expect(() => OfferSearch.create({ source: 'indeed' })).toThrow(/Source inconnue/);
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
      'normalized.comparableSalary.min': { $lte: 40000 },
      'normalized.comparableSalary.max': { $gte: 30000 },
    });
  });

  it('un minimum seul n’impose pas de plafond, mais exige un salaire exploitable', () => {
    expect(offerSearchFilter(OfferSearch.create({ salaryMin: '30000' }))).toEqual({
      status: 'open',
      'normalized.comparableSalary.max': { $gte: 30000 },
    });
  });

  it('un maximum seul n’impose pas de plancher ; une comparaison numérique écarte déjà les salaires absents', () => {
    expect(offerSearchFilter(OfferSearch.create({ salaryMax: '25000' }))).toEqual({
      status: 'open',
      'normalized.comparableSalary.min': { $lte: 25000 },
    });
  });
});
