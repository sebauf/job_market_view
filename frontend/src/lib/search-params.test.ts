import { describe, expect, it } from 'vitest';
import {
  advancedFilterCount,
  buildOfferQueryString,
  MAX_ROME_SELECTIONS,
  parseDepartement,
  parseOfferListParams,
  parseRegion,
  parseRome,
  parseRomeNodes,
} from './search-params';

describe('paramètres d’URL', () => {
  it('lit une recherche complète', () => {
    expect(
      parseOfferListParams({ q: ' boulanger ', rome: 'd1102', region: '53', contract: 'cdi', source: 'adzuna', page: '3' }),
    ).toEqual({
      q: 'boulanger',
      rome: ['D1102'],
      region: '53',
      contract: 'cdi',
      salaryMin: null,
      salaryMax: null,
      source: 'adzuna',
      page: 3,
    });
  });

  it('ignore les valeurs aberrantes au lieu de provoquer une erreur', () => {
    expect(
      parseOfferListParams({
        rome: 'zz',
        region: 'Bretagne',
        contract: '<script>',
        salaryMin: '30k',
        salaryMax: '9999999',
        source: 'Adzuna!',
        page: '-2',
      }),
    ).toEqual({ q: null, rome: [], region: null, contract: null, salaryMin: null, salaryMax: null, source: null, page: 1 });
  });

  it('prend la première valeur d’un paramètre répété', () => {
    expect(parseRome(['K2304', 'D1102'])).toBe('K2304');
    expect(parseRegion(undefined)).toBeNull();
  });

  it.each([
    ['69', '69'],
    ['2a', '2A'],
    ['974', '974'],
    ['979', null],
    ['unknown', null],
    [undefined, null],
  ])('lit le département %p', (raw, expected) => {
    expect(parseDepartement(raw)).toBe(expected);
  });

  it('garde la source dans l’URL et la compte parmi les filtres avancés', () => {
    expect(buildOfferQueryString({ source: 'choisir_le_service_public' })).toBe('?source=choisir_le_service_public');
    expect(
      advancedFilterCount({ q: null, rome: [], region: null, contract: null, salaryMin: null, salaryMax: null, source: 'adzuna', page: 1 }),
    ).toBe(1);
  });

  it('reconstruit une URL sans filtre vide ni page 1', () => {
    expect(buildOfferQueryString({ q: 'aide soignant', region: null, page: 1 })).toBe('?q=aide+soignant');
    expect(buildOfferQueryString({ rome: ['K2304'], page: 2 })).toBe('?rome=K2304&page=2');
    expect(buildOfferQueryString({})).toBe('');
  });

  it('lit des codes ROME de tout niveau, répétés ou séparés par des virgules', () => {
    expect(parseRomeNodes(['k23', 'M1805,H', 'K23', 'K230', '<x>'])).toEqual(['K23', 'M1805', 'H']);
    expect(parseRomeNodes(undefined)).toEqual([]);
  });

  it('plafonne le nombre de codes ROME comme le backend', () => {
    const many = Array.from({ length: MAX_ROME_SELECTIONS + 5 }, (_, i) => `K${1000 + i}`);
    expect(parseRomeNodes(many)).toHaveLength(MAX_ROME_SELECTIONS);
  });

  it('remet dans l’ordre une fourchette de salaire inversée', () => {
    expect(parseOfferListParams({ salaryMin: '45000', salaryMax: '30000' })).toMatchObject({
      salaryMin: 30000,
      salaryMax: 45000,
    });
  });

  it('transmet métiers et salaire au backend sous une forme compacte', () => {
    expect(buildOfferQueryString({ rome: ['K23', 'M1805'], salaryMin: 30000, salaryMax: null })).toBe(
      '?rome=K23%2CM1805&salaryMin=30000',
    );
  });

  it('compte les filtres avancés actifs', () => {
    expect(advancedFilterCount(parseOfferListParams({ rome: 'K23,M1805', salaryMin: '30000' }))).toBe(3);
    expect(advancedFilterCount(parseOfferListParams({ q: 'tri' }))).toBe(0);
  });
});
