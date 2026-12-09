import { DEFAULT_PAGE_SIZE, MAX_PAGE, MAX_PAGE_SIZE, MAX_QUERY_LENGTH, OfferSearch } from './offer-search';
import { OfferId } from './offer-id';

describe('OfferSearch', () => {
  it('applique les valeurs par défaut quand rien n’est fourni', () => {
    const search = OfferSearch.create({});

    expect(search).toMatchObject({ text: null, romeCode: null, regionCode: null, contract: null, page: 1 });
    expect(search.pageSize).toBe(DEFAULT_PAGE_SIZE);
    expect(search.skip).toBe(0);
  });

  it('traite les chaînes vides comme des filtres absents', () => {
    expect(OfferSearch.create({ q: '  ', rome: '', region: '', contract: '' })).toMatchObject({
      text: null,
      romeCode: null,
      regionCode: null,
      contract: null,
    });
  });

  it('normalise le texte et valide les filtres', () => {
    const search = OfferSearch.create({ q: '  aide   soignant ', rome: 'j1501', region: '84', contract: 'CDI' });

    expect(search.text).toBe('aide soignant');
    expect(search.romeCode?.value).toBe('J1501');
    expect(search.regionCode?.value).toBe('84');
    expect(search.contract).toBe('cdi');
  });

  it('calcule le décalage de la page demandée', () => {
    expect(OfferSearch.create({ page: '3', pageSize: '10' }).skip).toBe(20);
  });

  it.each([
    ['une page nulle', { page: '0' }],
    ['une page décimale', { page: '1.5' }],
    ['une page au-delà du plafond', { page: String(MAX_PAGE + 1) }],
    ['une page trop grande', { pageSize: String(MAX_PAGE_SIZE + 1) }],
    ['un texte trop long', { q: 'x'.repeat(MAX_QUERY_LENGTH + 1) }],
  ])('refuse %s', (_label, input) => {
    expect(() => OfferSearch.create(input)).toThrow(/Recherche invalide/);
  });

  it('refuse un code ROME mal formé', () => {
    expect(() => OfferSearch.create({ rome: 'K23' })).toThrow(/Code ROME invalide/);
  });
});

describe('OfferId', () => {
  it('accepte un identifiant alphanumérique', () => {
    expect(OfferId.create('201BXYZ').value).toBe('201BXYZ');
  });

  it.each([[''], ['abc$'], ['{"$gt":""}'], ['a'.repeat(21)], [undefined]])('refuse %p', (raw) => {
    expect(() => OfferId.create(raw)).toThrow(/Identifiant d'offre invalide/);
  });
});
