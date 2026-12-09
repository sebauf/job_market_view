import { InvalidInputError } from './domain-error';

/**
 * Objet-valeur : code de région du Code officiel géographique de l'INSEE,
 * sur deux chiffres (`11` = Île-de-France, `84` = Auvergne-Rhône-Alpes).
 *
 * C'est la forme écrite par le pipeline dans `normalized.location.regionCode`
 * (cf. pipeline/src/refine/regions.py). On ne vérifie que la forme : un code
 * bien formé mais inconnu ne trouve simplement aucune offre.
 */
export class RegionCode {
  private static readonly PATTERN = /^\d{2}$/;

  private constructor(readonly value: string) {}

  static create(raw: unknown): RegionCode {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!RegionCode.PATTERN.test(value)) throw new InvalidRegionCode(raw);
    return new RegionCode(value);
  }
}

export class InvalidRegionCode extends InvalidInputError {
  readonly code = 'INVALID_REGION_CODE';

  constructor(raw: unknown) {
    super(`Code de région invalide (« ${String(raw)} ») : deux chiffres, code INSEE (par exemple 11).`);
  }
}
