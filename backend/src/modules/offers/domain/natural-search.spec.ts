import { INTERPRETATION_INSTRUCTIONS, INTERPRETATION_SCHEMA, parseQuestion, questionKey, toSearchCriteria } from './natural-search';

describe('parseQuestion', () => {
  it('réduit les espaces', () => {
    expect(parseQuestion('  CDI   à Lyon \n')).toBe('CDI à Lyon');
  });

  it.each([
    ['une question absente', undefined],
    ['une question vide', '   '],
    ['une question trop longue', 'a'.repeat(301)],
    ['une valeur qui n’est pas du texte', ['CDI']],
  ])('refuse %s', (_label, raw) => {
    expect(() => parseQuestion(raw)).toThrow(expect.objectContaining({ code: 'INVALID_QUESTION' }) as Error);
  });
});

describe('questionKey', () => {
  it('ignore casse, accents et ponctuation', () => {
    expect(questionKey('Développeur, à Lyon !')).toBe(questionKey('developpeur a lyon'));
  });
});

describe('toSearchCriteria', () => {
  it('traduit une réponse complète en filtres de /offers', () => {
    const result = toSearchCriteria({
      keywords: ' développeur  python ',
      region: 'Auvergne-Rhône-Alpes',
      contract: 'cdi',
      salaryMin: 45000,
      salaryMax: null,
    });

    expect(result).toEqual({
      criteria: { q: 'développeur python', region: '84', contract: 'cdi', salaryMin: 45000, salaryMax: null },
      ignored: [],
    });
  });

  it('reconnaît une région écrite sans accents ou donnée par son code', () => {
    expect(toSearchCriteria({ region: 'auvergne rhone alpes' }).criteria.region).toBe('84');
    expect(toSearchCriteria({ region: '53' }).criteria.region).toBe('53');
  });

  it('écarte et signale une région, un contrat hors liste', () => {
    const result = toSearchCriteria({ region: 'Lyonnais', contract: 'stage' });

    expect(result.criteria).toMatchObject({ region: null, contract: null });
    expect(result.ignored).toEqual(['région inconnue : Lyonnais', 'contrat inconnu : stage']);
  });

  it('n’accepte pas les catégories de reste du pipeline', () => {
    expect(toSearchCriteria({ contract: 'unknown' }).criteria.contract).toBeNull();
  });

  it.each([
    ['des milliers recopiés sans conversion', 45, 45_000],
    ['un salaire mensuel', 2_500, 30_000],
    ['un salaire annuel', 38_000, 38_000],
  ])('convertit %s en brut annuel', (_label, raw, expected) => {
    expect(toSearchCriteria({ salaryMin: raw }).criteria.salaryMin).toBe(expected);
  });

  it.each([
    ['trop petit pour être un salaire', 3],
    ['au-delà du plafond des offres', 500_000],
    ['pas un nombre', '45k'],
  ])('écarte un montant %s', (_label, raw) => {
    const result = toSearchCriteria({ salaryMax: raw });

    expect(result.criteria.salaryMax).toBeNull();
    expect(result.ignored).toEqual([`salaire maximum invraisemblable : ${raw}`]);
  });

  it('remet dans l’ordre des bornes inversées', () => {
    expect(toSearchCriteria({ salaryMin: 50_000, salaryMax: 40_000 }).criteria).toMatchObject({
      salaryMin: 40_000,
      salaryMax: 50_000,
    });
  });

  it('coupe des mots-clés trop longs au dernier mot entier', () => {
    const q = toSearchCriteria({ keywords: 'technicien '.repeat(12) }).criteria.q ?? '';

    expect(q.length).toBeLessThanOrEqual(100);
    expect(q.endsWith('technicien')).toBe(true);
  });

  it('rend des filtres vides pour une réponse illisible, sans lever', () => {
    expect(toSearchCriteria('Bonjour')).toEqual({
      criteria: { q: null, region: null, contract: null, salaryMin: null, salaryMax: null },
      ignored: ['réponse du modèle illisible'],
    });
  });
});

describe('consigne et schéma', () => {
  it('proposent les mêmes listes fermées', () => {
    for (const region of INTERPRETATION_SCHEMA.properties.region.enum.filter(Boolean)) {
      expect(INTERPRETATION_INSTRUCTIONS).toContain(String(region));
    }
    for (const contract of INTERPRETATION_SCHEMA.properties.contract.enum.filter(Boolean)) {
      expect(INTERPRETATION_INSTRUCTIONS).toContain(String(contract));
    }
  });

  it('ont des exemples qui passent eux-mêmes la validation', () => {
    const examples = [...INTERPRETATION_INSTRUCTIONS.matchAll(/→ (\{.*\})/g)].map((m) => JSON.parse(m[1]) as unknown);

    expect(examples).toHaveLength(2);
    for (const example of examples) expect(toSearchCriteria(example).ignored).toEqual([]);
  });
});
