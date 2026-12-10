import { InvalidInputError } from './domain-error';

/** Les trois niveaux de l'arborescence ROME, du plus large au plus fin. */
export type RomeLevel = 'grand_domaine' | 'domaine' | 'metier';

/**
 * Objet-valeur : un nœud de l'arborescence ROME, désigné par son code, qui
 * est aussi le **préfixe** des codes métier qu'il contient :
 *
 * | niveau          | exemple | contient          |
 * |-----------------|---------|-------------------|
 * | grand domaine   | `K`     | tout code en K…   |
 * | domaine pro.    | `K23`   | tout code en K23… |
 * | métier (fiche)  | `K2304` | lui-même          |
 *
 * C'est ce qui permet de filtrer les offres par préfixe du `romeCode`, sans
 * table de correspondance.
 */
export class RomeNodeCode {
  private static readonly PATTERN = /^[A-N](\d{2}(\d{2})?)?$/;
  private static readonly LEVEL_BY_LENGTH: Record<number, RomeLevel> = { 1: 'grand_domaine', 3: 'domaine', 5: 'metier' };

  private constructor(
    readonly value: string,
    readonly level: RomeLevel,
  ) {}

  static create(raw: unknown): RomeNodeCode {
    const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (!RomeNodeCode.PATTERN.test(value)) throw new InvalidRomeNodeCode(raw);
    return new RomeNodeCode(value, RomeNodeCode.LEVEL_BY_LENGTH[value.length]);
  }

  /** Vrai si le métier `romeCode` appartient à ce nœud (ou est ce nœud). */
  contains(romeCode: string): boolean {
    return romeCode.startsWith(this.value);
  }
}

export class InvalidRomeNodeCode extends InvalidInputError {
  readonly code = 'INVALID_ROME_CODE';

  constructor(raw: unknown) {
    super(
      `Code ROME invalide (« ${String(raw)} ») : un grand domaine (K), un domaine (K23) ou un métier (K2304).`,
    );
  }
}
