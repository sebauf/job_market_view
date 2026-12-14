import { contractCited, regionsCited, salariesCited } from './question-clues';

describe('regionsCited', () => {
  it.each([
    ['infirmier en Bretagne', ['53']],
    ['boulanger à Lyon', ['84']],
    ['comptable à Lyon ou à Paris', ['11', '84']],
    ['vendeur en PACA', ['93']],
    ['développeur python télétravail CDD', []],
    // « centre » seul n'est pas une région ; Saint-Denis est ambigu (absent).
    ['agent de centre d’appels à Saint-Denis', []],
  ])('« %s »', (question, expected) => {
    expect([...regionsCited(question)].sort()).toEqual(expected);
  });
});

describe('contractCited', () => {
  it('reconnaît le mot du contrat, pas le métier', () => {
    expect(contractCited('développeur en CDD', 'cdd')).toBe(true);
    expect(contractCited('infirmier en Bretagne', 'self_employed')).toBe(false);
    expect(contractCited('infirmière libérale', 'self_employed')).toBe(true);
    expect(contractCited('serveur cet été', 'seasonal')).toBe(true);
  });
});

describe('salariesCited', () => {
  it.each([
    ['au moins 45k', [45_000]],
    ['au moins 45 k€', [45_000]],
    ['au moins 2000 euros', [24_000]],
    ['2 500 € par mois', [30_000]],
    ['38 000 € brut', [38_000]],
    ['30000 euros par an', [30_000]],
    ['intérim cariste Lille 12 euros de l’heure', [21_840]],
    ['12€/h', [21_840]],
    ['12,50 € brut de l’heure', [22_750]],
    ['2500 € brut par mois', [30_000]],
    ['3k par mois', [36_000]],
    ['taux horaire de 11 €', [20_020]],
    ['salaire mensuel brut 2000', [24_000]],
    ['CDI 35h', []],
    ['mission de 6 mois', []],
    ['500 € de l’heure', []],
    ['entre 30 et 40k', [30_000, 40_000]],
    ['CDI 35h, 3 ans d’expérience', []],
    ['boulanger à Lyon', []],
  ])('« %s »', (question, expected) => {
    expect(salariesCited(question)).toEqual(expected);
  });
});
