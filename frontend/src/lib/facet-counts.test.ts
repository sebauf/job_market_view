import { describe, expect, it } from 'vitest';
import { facetCount, optionLabel, showOffersLabel, type OfferFacets } from './facet-counts';

const FACETS: OfferFacets = {
  total: 12,
  rome: { all: 30, values: [{ value: 'K2303', count: 4 }, { value: 'K2304', count: 6 }, { value: 'M1805', count: 9 }] },
  region: { all: 20, values: [{ value: '53', count: 12 }] },
  contract: { all: 18, values: [{ value: 'cdi', count: 7 }] },
  source: { all: 30, values: [{ value: 'adzuna', count: 5 }, { value: 'france_travail', count: 25 }] },
  salaryMin: { all: 15, steps: [{ step: 30000, count: 8 }] },
  salaryMax: { all: 15, steps: [{ step: 30000, count: 5 }] },
};

describe('facetCount', () => {
  it('additionne les métiers d’un nœud ROME par préfixe', () => {
    expect(facetCount(FACETS, 'rome', 'K')).toBe(10);
    expect(facetCount(FACETS, 'rome', 'K23')).toBe(10);
    expect(facetCount(FACETS, 'rome', 'K2304')).toBe(6);
    expect(facetCount(FACETS, 'rome', 'A')).toBe(0);
  });

  it('lit les valeurs, le choix « tous » et une valeur absente', () => {
    expect(facetCount(FACETS, 'region', '53')).toBe(12);
    expect(facetCount(FACETS, 'region', '')).toBe(20);
    expect(facetCount(FACETS, 'contract', 'cdd')).toBe(0);
    expect(facetCount(FACETS, 'salaryMin', '30000')).toBe(8);
    expect(facetCount(FACETS, 'salaryMax', '')).toBe(15);
    expect(facetCount(FACETS, 'total', '')).toBe(12);
  });
});

describe('libellés', () => {
  it('ajoute le compte à une option, rien sans compte', () => {
    expect(optionLabel('Bretagne', 1234)).toBe('Bretagne · 1 234');
    expect(optionLabel('Bretagne', null)).toBe('Bretagne');
  });

  it('accorde le bouton du panneau', () => {
    expect(showOffersLabel(0)).toBe('Afficher 0 offre');
    expect(showOffersLabel(1)).toBe('Afficher 1 offre');
    expect(showOffersLabel(2)).toBe('Afficher 2 offres');
    expect(showOffersLabel(null)).toBe('Afficher les offres');
  });
});
