import { describe, expect, it } from 'vitest';
import { containsSelection, includedByAncestor, romeLabels } from './job-tree';

const TREE = {
  grandDomains: [
    {
      code: 'K',
      label: 'Services à la personne',
      openOffers: 3,
      domains: [{ code: 'K23', label: 'Propreté', openOffers: 3, jobs: [{ code: 'K2304', label: 'Agent de tri', openOffers: 3 }] }],
    },
  ],
};

describe('arbre des métiers', () => {
  it('donne le libellé de chaque niveau par son code', () => {
    const labels = romeLabels(TREE);
    expect([labels.get('K'), labels.get('K23'), labels.get('K2304')]).toEqual([
      'Services à la personne',
      'Propreté',
      'Agent de tri',
    ]);
  });

  it('ouvre un niveau qui contient un code coché', () => {
    expect(containsSelection('K', ['K2304'])).toBe(true);
    expect(containsSelection('K23', ['K23'])).toBe(true);
    expect(containsSelection('K22', ['K2304'])).toBe(false);
  });

  it('reconnaît un nœud inclus par un ancêtre coché', () => {
    expect(includedByAncestor('K2304', ['K'])).toBe(true);
    expect(includedByAncestor('K23', ['K23'])).toBe(false);
    expect(includedByAncestor('M1805', ['K'])).toBe(false);
  });
});
