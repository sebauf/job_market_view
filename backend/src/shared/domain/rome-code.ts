import { InvalidInputError } from './domain-error';

/**
 * Objet-valeur : code d'un métier du Répertoire opérationnel des métiers et
 * des emplois (ROME) de France Travail — une lettre (le grand domaine) et
 * quatre chiffres, par exemple `K2304` (agent de tri). Majuscules imposées :
 * c'est la forme du champ `romeCode` des offres.
 */
export class RomeCode {
  private static readonly PATTERN = /^[A-N]\d{4}$/;

  private constructor(readonly value: string) {}

  static create(raw: unknown): RomeCode {
    const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (!RomeCode.PATTERN.test(value)) throw new InvalidRomeCode(raw);
    return new RomeCode(value);
  }
}

export class InvalidRomeCode extends InvalidInputError {
  readonly code = 'INVALID_ROME_CODE';

  constructor(raw: unknown) {
    super(`Code ROME invalide (« ${String(raw)} ») : une lettre de A à N suivie de quatre chiffres, par exemple K2304.`);
  }
}
