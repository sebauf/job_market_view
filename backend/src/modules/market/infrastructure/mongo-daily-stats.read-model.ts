import { Inject, Injectable } from '@nestjs/common';
import { Collection, Db, Document } from 'mongodb';
import { TtlCache } from 'src/shared/infrastructure/cache/ttl-cache';
import { CLOCK, Clock } from 'src/shared/infrastructure/clock/clock';
import { MONGO_DB } from 'src/shared/infrastructure/mongo/mongo.tokens';
import {
  AgeDistribution,
  DailyStatsReadModel,
  DailyStatsRow,
  Distribution,
} from '../application/ports/daily-stats.read-model';
import { DailyStatsScope } from '../domain/daily-stats-scope';
import { MARKET_CACHE_TTL_MS } from './mongo-market.read-model';

/** Collection écrite chaque nuit par le pipeline (pipeline/src/aggregate/market_stats.py). */
export const DAILY_STATS_COLLECTION = 'market_stats_daily';

/** Champs lus : tout sauf les métadonnées internes du calcul (`computedAt`, `windowStart`, `scanId`). */
const PROJECTION = { computedAt: 0, windowStart: 0, scanId: 0 };

/**
 * Lecture de la photographie quotidienne. Pas d'agrégation : le pipeline a
 * déjà tout calculé, chaque écran lit au plus quelques milliers de lignes
 * indexées (`level + romeCode|departementCode + date`, index créés par le
 * pipeline). Même cache que les agrégats à la demande : la photographie ne
 * change qu'une fois par nuit.
 */
@Injectable()
export class MongoDailyStatsReadModel extends DailyStatsReadModel {
  private readonly rows: Collection;
  private readonly cache: TtlCache;

  constructor(@Inject(MONGO_DB) db: Db, @Inject(CLOCK) clock: Clock) {
    super();
    this.rows = db.collection(DAILY_STATS_COLLECTION);
    this.cache = new TtlCache(MARKET_CACHE_TTL_MS, clock);
  }

  latestDate(): Promise<string | null> {
    return this.cache.get('latestDate', async () => {
      const latest = await this.rows.findOne(
        { level: 'national' },
        { sort: { date: -1 }, projection: { date: 1 } },
      );
      return typeof latest?.date === 'string' ? latest.date : null;
    });
  }

  row(scope: DailyStatsScope, date: string): Promise<DailyStatsRow | null> {
    return this.cache.get(`row:${scope.key}:${date}`, async () => {
      const document = await this.rows.findOne({ ...scopeFilter(scope), date }, { projection: PROJECTION });
      return document ? toRow(document) : null;
    });
  }

  departements(romeCode: string | null, date: string): Promise<DailyStatsRow[]> {
    return this.cache.get(`departements:${romeCode ?? '*'}:${date}`, async () => {
      const filter = romeCode === null ? { level: 'departement' } : { level: 'rome_departement', romeCode };
      return (await this.rows.find({ ...filter, date }, { projection: PROJECTION }).toArray()).map(toRow);
    });
  }

  jobs(departementCode: string | null, date: string): Promise<DailyStatsRow[]> {
    return this.cache.get(`jobs:${departementCode ?? '*'}:${date}`, async () => {
      const filter =
        departementCode === null ? { level: 'rome' } : { level: 'rome_departement', departementCode };
      return (await this.rows.find({ ...filter, date }, { projection: PROJECTION }).toArray()).map(toRow);
    });
  }

  history(scope: DailyStatsScope, fromDate: string): Promise<DailyStatsRow[]> {
    return this.cache.get(`history:${scope.key}:${fromDate}`, async () => {
      const documents = await this.rows
        .find({ ...scopeFilter(scope), date: { $gte: fromDate } }, { projection: PROJECTION, sort: { date: 1 } })
        .toArray();
      return documents.map(toRow);
    });
  }
}

/** Filtre d'une seule case de la photographie. Fonction pure. */
export function scopeFilter(scope: DailyStatsScope): Document {
  return {
    level: scope.level,
    romeCode: scope.romeCode?.value ?? null,
    departementCode: scope.departementCode?.value ?? null,
  };
}

/** Document Mongo → ligne du port, en tolérant un champ manquant. Fonction pure. */
export function toRow(document: Document): DailyStatsRow {
  return {
    date: String(document.date),
    asOf: document.asOf instanceof Date ? document.asOf : new Date(document.asOf as string),
    scanComplete: document.scanComplete === true,
    romeCode: stringOrNull(document.romeCode),
    romeLabel: stringOrNull(document.romeLabel),
    departementCode: stringOrNull(document.departementCode),
    departementName: stringOrNull(document.departementName),
    openOffers: numberOr(document.openOffers, 0),
    newOffers: numberOr(document.newOffers, 0),
    closedOffers: numberOr(document.closedOffers, 0),
    age: { ...distributionOf(document.age), over30DaysShare: numberOr(document.age?.over30DaysShare, null) } as AgeDistribution,
    lifetime: distributionOf(document.lifetime),
    salary: distributionOf(document.salary),
  };
}

function distributionOf(value: Document | undefined): Distribution {
  return {
    sampleSize: numberOr(value?.sampleSize, 0),
    median: numberOr(value?.median, null),
    q1: numberOr(value?.q1, null),
    q3: numberOr(value?.q3, null),
  };
}

function numberOr<T extends number | null>(value: unknown, fallback: T): number | T {
  return typeof value === 'number' ? value : fallback;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}
