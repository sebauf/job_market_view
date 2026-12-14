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

const EMPTY = { keywords: null, region: null, contract: null, salaryMin: null, salaryMax: null };

describe('toSearchCriteria', () => {
  it('traduit une réponse fidèle à la question en filtres de /offers', () => {
    const result = toSearchCriteria(
      {
        keywords: ' développeur  python ',
        region: 'Auvergne-Rhône-Alpes',
        contract: 'cdi',
        salaryMin: 45000,
        salaryMax: null,
      },
      'CDI de développeur Python à Lyon, au moins 45k',
    );

    expect(result).toEqual({
      criteria: { q: 'développeur python', region: '84', contract: 'cdi', salaryMin: 45000, salaryMax: null },
      ignored: [],
    });
  });

  describe('questions relevées en production avec qwen2.5:1.5b (2026-12-14)', () => {
    it('« intérim cariste Lille 12 euros de l’heure » : le taux horaire devient un brut annuel', () => {
      const result = toSearchCriteria(
        { ...EMPTY, keywords: 'cariste', region: 'Hauts-de-France', contract: 'interim', salaryMin: 12000 },
        'intérim cariste Lille 12 euros de l’heure',
      );

      // 12 € × 151,67 h × 12 mois = 21 840 € (base horaire du pipeline, normalisation v3).
      expect(result.criteria).toEqual({ q: 'cariste', region: '32', contract: 'interim', salaryMin: 21840, salaryMax: null });
      expect(result.ignored).toEqual(['salaire minimum corrigé d’après la question : 12000 → 21840']);
    });

    it('« vendeur à Marseille » : la région inventée est corrigée en Provence-Alpes-Côte d’Azur', () => {
      const result = toSearchCriteria({ ...EMPTY, keywords: 'vendeur', region: 'Occitanie' }, 'vendeur à Marseille');

      expect(result.criteria.region).toBe('93');
      expect(result.ignored).toEqual(['région corrigée d’après la question : Occitanie → Provence-Alpes-Côte d\'Azur']);
    });

    it('« infirmier en Bretagne » : le contrat inventé est écarté', () => {
      const result = toSearchCriteria(
        { ...EMPTY, keywords: 'infirmier', region: 'Bretagne', contract: 'self_employed' },
        'infirmier en Bretagne',
      );

      expect(result.criteria).toEqual({ q: 'infirmier', region: '53', contract: null, salaryMin: null, salaryMax: null });
      expect(result.ignored).toEqual(['contrat absent de la question : Indépendant, franchise']);
    });

    it('« développeur python télétravail CDD » : la région inventée est écartée, le CDD gardé', () => {
      const result = toSearchCriteria(
        { ...EMPTY, keywords: 'développeur python', region: 'Grand Est', contract: 'cdd' },
        'développeur python télétravail CDD',
      );

      expect(result.criteria).toMatchObject({ region: null, contract: 'cdd' });
      expect(result.ignored).toEqual(['région absente de la question : Grand Est']);
    });

    it('« boulanger à Lyon au moins 2000 euros » : région et salaire mensuel corrigés', () => {
      const result = toSearchCriteria(
        { ...EMPTY, keywords: 'boulanger', region: 'Île-de-France', salaryMin: 20000 },
        'boulanger à Lyon au moins 2000 euros',
      );

      expect(result.criteria).toEqual({ q: 'boulanger', region: '84', contract: null, salaryMin: 24000, salaryMax: null });
      expect(result.ignored).toEqual([
        'région corrigée d’après la question : Île-de-France → Auvergne-Rhône-Alpes',
        'salaire minimum corrigé d’après la question : 20000 → 24000',
      ]);
    });
  });

  it('prend la région d’une ville citée quand le modèle n’en donne pas', () => {
    expect(toSearchCriteria({ ...EMPTY, keywords: 'serveur' }, 'serveur à Brest').criteria.region).toBe('53');
  });

  it('reconnaît une région écrite sans accents ou donnée par son code, si la question la cite', () => {
    expect(toSearchCriteria({ region: 'auvergne rhone alpes' }, 'cuisinier en Rhône-Alpes').criteria.region).toBe('84');
    expect(toSearchCriteria({ region: '53' }, 'cuisinier à Rennes').criteria.region).toBe('53');
  });

  it('écarte la proposition du modèle quand la question cite plusieurs régions sans elle', () => {
    const result = toSearchCriteria({ region: 'Occitanie' }, 'comptable à Lyon ou à Paris');

    expect(result.criteria.region).toBeNull();
    expect(result.ignored).toEqual(['région absente de la question : Occitanie']);
  });

  it('écarte et signale une région, un contrat hors liste', () => {
    const result = toSearchCriteria({ region: 'Lyonnais', contract: 'stage' }, 'stage');

    expect(result.criteria).toMatchObject({ region: null, contract: null });
    expect(result.ignored).toEqual(['région inconnue : Lyonnais', 'contrat inconnu : stage']);
  });

  it('n’accepte pas les catégories de reste du pipeline', () => {
    expect(toSearchCriteria({ contract: 'unknown' }, 'unknown').criteria.contract).toBeNull();
  });

  it.each([
    ['des milliers recopiés sans conversion', 45, 'au moins 45k', 45_000],
    ['un salaire mensuel', 2_500, '2 500 € par mois', 30_000],
    ['un salaire annuel', 38_000, '38 000 € brut', 38_000],
    ['un montant dit annuel', 30_000, '30000 euros par an', 30_000],
  ])('garde %s cité par la question', (_label, raw, question, expected) => {
    expect(toSearchCriteria({ salaryMin: raw }, question).criteria.salaryMin).toBe(expected);
  });

  it('écarte un salaire que la question ne donne pas', () => {
    const result = toSearchCriteria({ salaryMin: 30_000 }, 'plombier en CDI, 35h');

    expect(result.criteria.salaryMin).toBeNull();
    expect(result.ignored).toEqual(['salaire minimum absent de la question : 30000']);
  });

  it.each([
    ['trop petit pour être un salaire', 3],
    ['au-delà du plafond des offres', 500_000],
    ['pas un nombre', '45k'],
  ])('écarte un montant %s', (_label, raw) => {
    const result = toSearchCriteria({ salaryMax: raw }, 'question sans montant');

    expect(result.criteria.salaryMax).toBeNull();
    expect(result.ignored).toEqual([`salaire maximum invraisemblable : ${raw}`]);
  });

  it('remet dans l’ordre des bornes inversées', () => {
    expect(toSearchCriteria({ salaryMin: 50_000, salaryMax: 40_000 }, 'entre 40k et 50k').criteria).toMatchObject({
      salaryMin: 40_000,
      salaryMax: 50_000,
    });
  });

  it('coupe des mots-clés trop longs au dernier mot entier', () => {
    const q = toSearchCriteria({ keywords: 'technicien '.repeat(12) }, 'technicien').criteria.q ?? '';

    expect(q.length).toBeLessThanOrEqual(100);
    expect(q.endsWith('technicien')).toBe(true);
  });

  it('rend des filtres vides pour une réponse illisible, sans lever', () => {
    expect(toSearchCriteria('Bonjour', 'Bonjour')).toEqual({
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

  it('ont des exemples qui passent eux-mêmes la validation, sans correction', () => {
    const examples = [...INTERPRETATION_INSTRUCTIONS.matchAll(/« (.*) » → (\{.*\})/g)].map(
      (m) => [m[2] ? (JSON.parse(m[2]) as unknown) : null, m[1]] as const,
    );

    expect(examples).toHaveLength(3);
    for (const [answer, question] of examples) expect(toSearchCriteria(answer, question).ignored).toEqual([]);
  });
});
