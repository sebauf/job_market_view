import { OfferSearch } from '../domain/offer-search';
import { offerSearchFilter } from './offer.filter';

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
      'payload.romeCode': 'D1102',
      'normalized.location.regionCode': '53',
      'normalized.contract.category': 'cdd',
    });
  });
});
