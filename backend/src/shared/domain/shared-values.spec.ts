import { contractCategoryLabel, parseContractCategory } from './contract-category';
import { DepartementCode } from './departement-code';
import { RegionCode } from './region-code';
import { RomeCode } from './rome-code';
import { RomeNodeCode } from './rome-node-code';

describe('RomeCode', () => {
  it('normalise la casse et les espaces', () => {
    expect(RomeCode.create(' k2304 ').value).toBe('K2304');
  });

  it.each([['K230'], ['Z2304'], ['K23045'], [''], [null], [42]])('refuse %p', (raw) => {
    expect(() => RomeCode.create(raw)).toThrow(/Code ROME invalide/);
  });
});

describe('RegionCode', () => {
  it('accepte un code INSEE sur deux chiffres', () => {
    expect(RegionCode.create('84').value).toBe('84');
  });

  it.each([['1'], ['2A'], ['011'], [undefined]])('refuse %p', (raw) => {
    expect(() => RegionCode.create(raw)).toThrow(/Code de région invalide/);
  });
});

describe('DepartementCode', () => {
  it.each([['69', '69'], [' 2a ', '2A'], ['974', '974']])('accepte %p', (raw, expected) => {
    expect(DepartementCode.create(raw).value).toBe(expected);
  });

  it.each([['6'], ['2C'], ['979'], ['unknown'], [undefined]])('refuse %p', (raw) => {
    expect(() => DepartementCode.create(raw)).toThrow(/Code de département invalide/);
  });

  it.each([[undefined], [null], [''], ['  ']])('optional : %p absent donne null', (raw) => {
    expect(DepartementCode.optional(raw)).toBeNull();
  });

  it('optional valide un code présent', () => {
    expect(DepartementCode.optional('2a')?.value).toBe('2A');
    expect(() => DepartementCode.optional('2C')).toThrow(/Code de département invalide/);
  });
});

describe('catégorie de contrat', () => {
  it('accepte une catégorie connue, quelle que soit la casse', () => {
    expect(parseContractCategory('CDI')).toBe('cdi');
  });

  it('refuse une catégorie inconnue en listant les valeurs attendues', () => {
    expect(() => parseContractCategory('stage')).toThrow(/cdi, cdd, interim/);
  });

  it('rend telle quelle une catégorie inconnue lue en base', () => {
    expect(contractCategoryLabel('seasonal')).toBe('Saisonnier');
    expect(contractCategoryLabel('nouvelle')).toBe('nouvelle');
  });
});

describe('RomeNodeCode', () => {
  it.each([
    ['k', 'K', 'grand_domaine'],
    [' K23 ', 'K23', 'domaine'],
    ['k2304', 'K2304', 'metier'],
  ])('reconnaît %p comme %p (%s)', (raw, value, level) => {
    expect(RomeNodeCode.create(raw)).toMatchObject({ value, level });
  });

  it.each([['K2'], ['K230'], ['Z23'], ['K23045'], [''], [null]])('refuse %p', (raw) => {
    expect(() => RomeNodeCode.create(raw)).toThrow(/Code ROME invalide/);
  });

  it('contient les métiers dont le code commence par le sien', () => {
    expect(RomeNodeCode.create('K23').contains('K2304')).toBe(true);
    expect(RomeNodeCode.create('K23').contains('K2401')).toBe(false);
  });
});
