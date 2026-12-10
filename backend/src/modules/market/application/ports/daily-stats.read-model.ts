import { DailyStatsScope } from '../../domain/daily-stats-scope';

/** Distribution brute (non masquée) écrite par le pipeline. */
export interface Distribution {
  sampleSize: number;
  median: number | null;
  q1: number | null;
  q3: number | null;
}

export interface AgeDistribution extends Distribution {
  /** Part des offres ouvertes en ligne depuis plus de 30 jours, entre 0 et 1. */
  over30DaysShare: number | null;
}

/** Une ligne de `market_stats_daily` : un jour, un métier et/ou un département. */
export interface DailyStatsRow {
  /** `AAAA-MM-JJ`, jour de la photographie (heure de Paris). */
  date: string;
  /** Début du balayage photographié. */
  asOf: Date;
  scanComplete: boolean;
  romeCode: string | null;
  romeLabel: string | null;
  departementCode: string | null;
  departementName: string | null;
  openOffers: number;
  newOffers: number;
  closedOffers: number;
  /** Âge des offres ouvertes, en jours. */
  age: AgeDistribution;
  /** Durée de vie des offres fermées dans la fenêtre, en jours. */
  lifetime: Distribution;
  /** Brut annuel équivalent temps plein, en euros. */
  salary: Distribution;
}

/**
 * Port de lecture de la photographie quotidienne écrite par le pipeline.
 * Valeurs brutes : le masquage des salaires se fait dans les queries.
 */
export abstract class DailyStatsReadModel {
  /** Jour de la dernière photographie, `null` avant la première. */
  abstract latestDate(): Promise<string | null>;
  abstract row(scope: DailyStatsScope, date: string): Promise<DailyStatsRow | null>;
  /** Lignes par département d'un jour, pour un métier (`romeCode`) ou tous (`null`). */
  abstract departements(romeCode: string | null, date: string): Promise<DailyStatsRow[]>;
  /** Lignes par métier d'un jour, dans un département ou France entière (`null`). */
  abstract jobs(departementCode: string | null, date: string): Promise<DailyStatsRow[]>;
  /** Lignes d'un périmètre, du jour `fromDate` inclus au plus récent, dans l'ordre chronologique. */
  abstract history(scope: DailyStatsScope, fromDate: string): Promise<DailyStatsRow[]>;
}
