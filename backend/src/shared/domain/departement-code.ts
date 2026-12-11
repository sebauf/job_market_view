import { InvalidInputError } from './domain-error';

/**
 * Objet-valeur : code de département du Code officiel géographique de
 * l'INSEE — deux chiffres en métropole (`2A`, `2B` pour la Corse), trois
 * chiffres outre-mer (`971` à `978`).
 *
 * C'est la forme écrite par le pipeline dans `normalized.location.departementCode`
 * et dans `market_stats_daily` (cf. pipeline/src/refine/regions.py). On ne
 * vérifie que la forme : un code bien formé mais inconnu ne trouve rien.
 */
export class DepartementCode {
  private static readonly PATTERN = /^(\d{2}|2[AB]|97[1-8])$/;

  private constructor(readonly value: string) {}

  static create(raw: unknown): DepartementCode {
    const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (!DepartementCode.PATTERN.test(value)) throw new InvalidDepartementCode(raw);
    return new DepartementCode(value);
  }

  /** Paramètre facultatif : `null` s'il est absent ou vide, sinon validé comme `create`. */
  static optional(raw: unknown): DepartementCode | null {
    const blank = raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '');
    return blank ? null : DepartementCode.create(raw);
  }
}

export class InvalidDepartementCode extends InvalidInputError {
  readonly code = 'INVALID_DEPARTEMENT_CODE';

  constructor(raw: unknown) {
    super(
      `Code de département invalide (« ${String(raw)} ») : code INSEE, par exemple 69, 2A ou 974.`,
    );
  }
}
