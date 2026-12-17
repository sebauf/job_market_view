import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE,
  MAX_PAGE_SIZE,
  MAX_QUERY_LENGTH,
  MAX_ROME_SELECTIONS,
  MAX_SALARY_BOUND,
  OfferSearch,
} from './offer-search';
import { OfferId } from './offer-id';

describe('OfferSearch', () => {
  it('applique les valeurs par défaut quand rien n’est fourni', () => {
    const search = OfferSearch.create({});

    expect(search).toMatchObject({ text: null, romeCodes: [], regionCode: null, contract: null, salary: null, page: 1 });
    expect(search.pageSize).toBe(DEFAULT_PAGE_SIZE);
    expect(search.skip).toBe(0);
  });

  it('traite les chaînes vides comme des filtres absents', () => {
    expect(
      OfferSearch.create({ q: '  ', rome: '', region: '', contract: '', salaryMin: '', salaryMax: '' }),
    ).toMatchObject({
      text: null,
      romeCodes: [],
      salary: null,
      regionCode: null,
      contract: null,
    });
  });

  it('normalise le texte et valide les filtres', () => {
    const search = OfferSearch.create({ q: '  aide   soignant ', rome: 'j1501', region: '84', contract: 'CDI' });

    expect(search.text).toBe('aide soignant');
    expect(search.romeCodes.map((code) => code.value)).toEqual(['J1501']);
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
    expect(() => OfferSearch.create({ rome: 'K23,K230' })).toThrow(/Code ROME invalide/);
  });

  it('accepte plusieurs codes ROME de tout niveau, sans doublon', () => {
    const search = OfferSearch.create({ rome: 'k23, M1805,,K23,H' });

    expect(search.romeCodes.map((code) => [code.value, code.level])).toEqual([
      ['K23', 'domaine'],
      ['M1805', 'metier'],
      ['H', 'grand_domaine'],
    ]);
  });

  it('refuse trop de codes ROME à la fois', () => {
    const codes = Array.from({ length: MAX_ROME_SELECTIONS + 1 }, (_, i) => `K${String(1000 + i)}`).join(',');

    expect(() => OfferSearch.create({ rome: codes })).toThrow(/au plus/);
  });

  it('lit une fourchette de salaire, chaque borne étant facultative', () => {
    expect(OfferSearch.create({ salaryMin: '30000', salaryMax: '45000' }).salary).toEqual({ min: 30000, max: 45000 });
    expect(OfferSearch.create({ salaryMin: '30000' }).salary).toEqual({ min: 30000, max: null });
    expect(OfferSearch.create({ salaryMax: '25000' }).salary).toEqual({ min: null, max: 25000 });
  });

  it.each([
    ['un minimum au-dessus du maximum', { salaryMin: '40000', salaryMax: '30000' }],
    ['une borne négative', { salaryMin: '-1' }],
    ['une borne au-delà du plafond', { salaryMax: String(MAX_SALARY_BOUND + 1) }],
    ['une borne non entière', { salaryMin: '30k' }],
  ])('refuse %s', (_label, input) => {
    expect(() => OfferSearch.create(input)).toThrow(/Recherche invalide/);
  });
});

describe('OfferId', () => {
  it('accepte un identifiant alphanumérique', () => {
    expect(OfferId.create('201BXYZ').value).toBe('201BXYZ');
  });

  it.each([['adzuna-4950123456'], ['csp-29a2311a369238c3']])('accepte l’identifiant préfixé d’une autre source %p', (raw) => {
    expect(OfferId.create(raw).value).toBe(raw);
  });

  it.each([[''], ['abc$'], ['-abc'], ['{"$gt":""}'], ['a'.repeat(41)], [undefined]])('refuse %p', (raw) => {
    expect(() => OfferId.create(raw)).toThrow(/Identifiant d'offre invalide/);
  });
});

describe('OfferSearch.without — base des comptes par choix', () => {
  const full = OfferSearch.create({
    q: 'boulanger',
    rome: 'D11',
    region: '53',
    contract: 'cdi',
    salaryMin: '25000',
    salaryMax: '40000',
    page: '4',
  });

  it('retire le seul critère compté, garde les autres', () => {
    expect(full.without('rome')).toMatchObject({ text: 'boulanger', romeCodes: [], contract: 'cdi', page: 1 });
    expect(full.without('region').regionCode).toBeNull();
    expect(full.without('region').romeCodes.map((code) => code.value)).toEqual(['D11']);
    expect(full.without('contract').contract).toBeNull();
  });

  it('pour le salaire, ne retire que la borne comptée', () => {
    expect(full.without('salaryMin').salary).toEqual({ min: null, max: 40000 });
    expect(full.without('salaryMax').salary).toEqual({ min: 25000, max: null });
    expect(OfferSearch.create({ salaryMin: '25000' }).without('salaryMin').salary).toBeNull();
  });

  it('donne la même clé à deux recherches équivalentes, page comprise', () => {
    const a = OfferSearch.create({ rome: 'M1805,K23', region: '53', page: '2' });
    const b = OfferSearch.create({ rome: 'K23,M1805', region: '53' });
    expect(a.criteriaKey).toBe(b.criteriaKey);
    expect(a.criteriaKey).not.toBe(OfferSearch.create({ rome: 'K23' }).criteriaKey);
  });
});
