import { groupWorkContexts, transitionLabels } from './job-sheet';

describe('Fiche métier — règles', () => {
  it('groupe les contextes par catégorie, dans l’ordre d’apparition, sans doublon', () => {
    const groups = groupWorkContexts([
      { category: 'CONDITIONS_TRAVAIL', label: 'Télétravail' },
      { category: 'LIEU_ET_DEPLACEMENT', label: 'Déplacements' },
      { category: 'CONDITIONS_TRAVAIL', label: 'Station assise' },
      { category: 'CONDITIONS_TRAVAIL', label: 'Télétravail' },
    ]);

    expect(groups).toEqual([
      { category: 'CONDITIONS_TRAVAIL', label: 'Conditions de travail', items: ['Télétravail', 'Station assise'] },
      { category: 'LIEU_ET_DEPLACEMENT', label: 'Lieux et déplacements', items: ['Déplacements'] },
    ]);
  });

  it('donne un libellé lisible à une catégorie inconnue ou absente', () => {
    const groups = groupWorkContexts([
      { category: 'NOUVELLE_CATEGORIE', label: 'A' },
      { category: null, label: 'B' },
    ]);

    expect(groups.map((group) => group.label)).toEqual(['Nouvelle categorie', 'Autres contextes']);
  });

  it('nomme les transitions auxquelles le métier participe', () => {
    expect(transitionLabels({ ecological: true, digital: true, demographic: false })).toEqual([
      'Transition écologique',
      'Transition numérique',
    ]);
    expect(transitionLabels({ ecological: false, digital: false, demographic: false })).toEqual([]);
  });
});
