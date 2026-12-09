import { RegionCode } from 'src/shared/domain/region-code';
import { RomeCode } from 'src/shared/domain/rome-code';

/**
 * Objet-valeur : le périmètre d'un indicateur — un métier, une région, les
 * deux ou aucun (France entière, tous métiers).
 */
export class MarketScope {
  private constructor(
    readonly romeCode: RomeCode | null,
    readonly regionCode: RegionCode | null,
  ) {}

  static create(input: { rome?: unknown; region?: unknown }): MarketScope {
    return new MarketScope(
      isBlank(input.rome) ? null : RomeCode.create(input.rome),
      isBlank(input.region) ? null : RegionCode.create(input.region),
    );
  }

  static all(): MarketScope {
    return new MarketScope(null, null);
  }

  /** Clé stable, pour un cache. */
  get key(): string {
    return `${this.romeCode?.value ?? '*'}|${this.regionCode?.value ?? '*'}`;
  }
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}
