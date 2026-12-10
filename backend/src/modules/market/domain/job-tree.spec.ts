import { buildJobTree, RomeReferentialNode } from './job-tree';

const REFERENTIAL: RomeReferentialNode[] = [
  { code: 'K', level: 'grand_domaine', label: 'Services à la personne et à la collectivité' },
  { code: 'K23', level: 'domaine', label: 'Propreté et environnement urbain' },
  { code: 'K2304', level: 'metier', label: 'Revalorisation de produits industriels' },
  { code: 'K2204', level: 'metier', label: 'Nettoyage de locaux' },
  { code: 'K22', level: 'domaine', label: 'Nettoyage et propreté industriels' },
];

describe('buildJobTree', () => {
  it('range chaque métier sous son domaine et son grand domaine, avec les effectifs cumulés', () => {
    const tree = buildJobTree(REFERENTIAL, [
      { romeCode: 'K2304', romeLabel: 'Agent de tri', openOffers: 80 },
      { romeCode: 'K2204', romeLabel: null, openOffers: 15 },
      { romeCode: 'K2303', romeLabel: 'Nettoyage des espaces urbains', openOffers: 5 },
    ]);

    expect(tree).toEqual([
      {
        code: 'K',
        label: 'Services à la personne et à la collectivité',
        openOffers: 100,
        domains: [
          {
            code: 'K22',
            label: 'Nettoyage et propreté industriels',
            openOffers: 15,
            jobs: [{ code: 'K2204', label: 'Nettoyage de locaux', openOffers: 15 }],
          },
          {
            code: 'K23',
            label: 'Propreté et environnement urbain',
            openOffers: 85,
            jobs: [
              { code: 'K2303', label: 'Nettoyage des espaces urbains', openOffers: 5 },
              { code: 'K2304', label: 'Revalorisation de produits industriels', openOffers: 80 },
            ],
          },
        ],
      },
    ]);
  });

  it('classe un code absent du référentiel par ses préfixes, libellé de repli', () => {
    const [grand] = buildJobTree([], [{ romeCode: 'M1805', romeLabel: 'Études et développement informatique', openOffers: 3 }]);

    expect(grand).toMatchObject({ code: 'M', label: 'M', openOffers: 3 });
    expect(grand.domains[0]).toMatchObject({ code: 'M18', label: 'M18' });
    expect(grand.domains[0].jobs[0].label).toBe('Études et développement informatique');
  });

  it('ignore les codes mal formés et les métiers sans offre', () => {
    expect(
      buildJobTree(REFERENTIAL, [
        { romeCode: 'unknown', romeLabel: null, openOffers: 9 },
        { romeCode: 'K2304', romeLabel: null, openOffers: 0 },
      ]),
    ).toEqual([]);
  });

  it('trie par libellé, sans tenir compte des accents ni de la casse', () => {
    const tree = buildJobTree(
      [
        { code: 'E', level: 'grand_domaine', label: 'Communication' },
        { code: 'J', level: 'grand_domaine', label: 'Santé' },
        { code: 'A', level: 'grand_domaine', label: 'agriculture' },
      ],
      [
        { romeCode: 'J1501', romeLabel: null, openOffers: 1 },
        { romeCode: 'E1101', romeLabel: null, openOffers: 1 },
        { romeCode: 'A1101', romeLabel: null, openOffers: 1 },
      ],
    );

    expect(tree.map((grand) => grand.label)).toEqual(['agriculture', 'Communication', 'Santé']);
  });
});
