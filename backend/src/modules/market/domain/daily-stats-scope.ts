import { DepartementCode } from 'src/shared/domain/departement-code';
import { RomeCode } from 'src/shared/domain/rome-code';

/**
 * Niveaux de la photographie quotidienne `market_stats_daily`, écrits par le
 * pipeline (cf. pipeline/src/aggregate/market_stats.py).
 */
export type DailyStatsLevel = 'national' | 'rome' | 'departement' | 'rome_departement';

/** Code de la case des offres sans métier ou sans département connu, écrit par le pipeline. */
export const UNKNOWN_CODE = 'unknown';

/**
 * Objet-valeur : le périmètre d'une statistique quotidienne — un métier, un
 * département, les deux ou aucun. Il désigne une seule ligne de la photographie.
 */
export class DailyStatsScope {
  private constructor(
    readonly romeCode: RomeCode | null,
    readonly departementCode: DepartementCode | null,
  ) {}

  static create(input: { rome?: unknown; departement?: unknown }): DailyStatsScope {
    return new DailyStatsScope(
      isBlank(input.rome) ? null : RomeCode.create(input.rome),
      isBlank(input.departement) ? null : DepartementCode.create(input.departement),
    );
  }

  get level(): DailyStatsLevel {
    if (this.romeCode && this.departementCode) return 'rome_departement';
    if (this.romeCode) return 'rome';
    if (this.departementCode) return 'departement';
    return 'national';
  }

  /** Clé stable, pour un cache. */
  get key(): string {
    return `${this.romeCode?.value ?? '*'}|${this.departementCode?.value ?? '*'}`;
  }
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}
