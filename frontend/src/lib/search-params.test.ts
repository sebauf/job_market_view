import { describe, expect, it } from 'vitest';
import { buildOfferQueryString, parseDepartement, parseOfferListParams, parseRegion, parseRome } from './search-params';

describe('paramètres d’URL', () => {
  it('lit une recherche complète', () => {
    expect(
      parseOfferListParams({ q: ' boulanger ', rome: 'd1102', region: '53', contract: 'cdi', page: '3' }),
    ).toEqual({ q: 'boulanger', rome: 'D1102', region: '53', contract: 'cdi', page: 3 });
  });

  it('ignore les valeurs aberrantes au lieu de provoquer une erreur', () => {
    expect(parseOfferListParams({ rome: 'zz', region: 'Bretagne', contract: '<script>', page: '-2' })).toEqual({
      q: null,
      rome: null,
      region: null,
      contract: null,
      page: 1,
    });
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

  it('reconstruit une URL sans filtre vide ni page 1', () => {
    expect(buildOfferQueryString({ q: 'aide soignant', region: null, page: 1 })).toBe('?q=aide+soignant');
    expect(buildOfferQueryString({ rome: 'K2304', page: 2 })).toBe('?rome=K2304&page=2');
    expect(buildOfferQueryString({})).toBe('');
  });
});
