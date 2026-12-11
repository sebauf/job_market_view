import { Inject, Injectable } from '@nestjs/common';
import { Collection, Db, Document } from 'mongodb';
import { TtlCache } from 'src/shared/infrastructure/cache/ttl-cache';
import { CLOCK, Clock } from 'src/shared/infrastructure/clock/clock';
import { MONGO_DB } from 'src/shared/infrastructure/mongo/mongo.tokens';
import {
  JobStats,
  MarketReadModel,
  MonthStats,
  OpenStockStats,
  RegionStats,
  ScanDates,
} from '../application/ports/market.read-model';
import { FtMarketCouple } from '../domain/ft-market';
import { FtMarketCoupleSeries, FtMarketPoint } from '../domain/ft-market-history';
import { HiringCompaniesCouple } from '../domain/hiring-companies';
import { JobAccessCouple } from '../domain/job-access';
import { JobSkills } from '../domain/job-bridges';
import { JobProfileSnapshot, PROFILE_KINDS, ProfileItem, ProfileKind } from '../domain/job-profile';
import { JobSheet } from '../domain/job-sheet';
import { RomeOfferCount, RomeReferentialNode } from '../domain/job-tree';
import { MarketScope } from '../domain/market-scope';
import {
  monthlySalariesPipeline,
  openOffersByRomePipeline,
  openStockPipeline,
  regionsPipeline,
  salarySampleOf,
  scopeMatch,
  topJobsPipeline,
} from './market.stages';

/** Ligne de `rome_job_sheets` : `_id` = code ROME, le reste est lu champ par champ (`toJobSheet`). */
type JobSheetDocument = Document & { _id: string };

/**
 * Durée de vie des agrégats en mémoire : 10 minutes. Les données ne changent
 * qu'une fois par nuit ; ce délai borne seulement le retard d'affichage après
 * la fin du DAG, sans recalculer le stock entier à chaque écran.
 */
export const MARKET_CACHE_TTL_MS = 10 * 60 * 1000;

/** `kind` des balayages complets dans `ingestion_runs` (cf. pipeline/src/collect/close_offers.py). */
const FULL_SCAN = 'full_scan';

/**
 * Agrégats calculés à la demande sur `offers`, puis gardés en cache.
 *
 * Choix assumé pour un premier jet : le plan cible (CLAUDE.md) fait calculer
 * les agrégats par le pipeline, une fois par nuit, et le backend ne ferait que
 * les lire. Si les temps de réponse deviennent gênants, c'est cette classe
 * qu'on remplacera — le port `MarketReadModel` ne changera pas.
 */
@Injectable()
export class MongoMarketReadModel extends MarketReadModel {
  private readonly offers: Collection;
  private readonly runs: Collection;
  private readonly romeReferentialNodes: Collection;
  private readonly romeJobSheets: Collection<JobSheetDocument>;
  private readonly ftMarket: Collection;
  private readonly hiringCompaniesCollection: Collection;
  private readonly jobAccessCollection: Collection;
  private readonly jobProfiles: Collection;
  private readonly cache: TtlCache;

  constructor(@Inject(MONGO_DB) db: Db, @Inject(CLOCK) clock: Clock) {
    super();
    this.offers = db.collection('offers');
    this.runs = db.collection('ingestion_runs');
    // Écrite par pipeline/src/collect/rome_referential.py ; quelques centaines de lignes.
    this.romeReferentialNodes = db.collection('rome_referential');
    // Écrite par pipeline/src/collect/rome_job_sheets.py ; ~1 900 fiches, lues par `_id`.
    this.romeJobSheets = db.collection<JobSheetDocument>('rome_job_sheets');
    // Écrite par pipeline/src/collect/ft_market_stats.py ; un document par couple
    // métier × département, index `romeCode` créé par le pipeline.
    this.ftMarket = db.collection('ft_market_quarterly');
    // Écrite par pipeline/src/collect/hiring_companies.py ; un document par couple métier × département.
    this.hiringCompaniesCollection = db.collection('hiring_companies');
    // Écrite par pipeline/src/collect/job_access.py ; un document par couple métier × département.
    this.jobAccessCollection = db.collection('ft_job_access');
    // Écrite par pipeline/src/aggregate/job_profiles.py ; un document par
    // (jour, métier), index `romeCode` + `date` créé par le pipeline.
    this.jobProfiles = db.collection('job_profiles_daily');
    this.cache = new TtlCache(MARKET_CACHE_TTL_MS, clock);
  }

  scanDates(): Promise<ScanDates> {
    return this.cache.get('scanDates', async () => {
      const [first, latest] = await Promise.all([
        this.runs.findOne({ kind: FULL_SCAN }, { sort: { startedAt: 1 }, projection: { startedAt: 1 } }),
        this.runs.findOne(
          { kind: FULL_SCAN, complete: true },
          { sort: { startedAt: -1 }, projection: { startedAt: 1 } },
        ),
      ]);
      return { first: dateOf(first?.startedAt), latestComplete: dateOf(latest?.startedAt) };
    });
  }

  openStock(scope: MarketScope): Promise<OpenStockStats> {
    return this.cache.get(`openStock:${scope.key}`, async () => {
      const [result] = await this.offers.aggregate(openStockPipeline(scope)).toArray();
      const totals: Document | undefined = result?.totals?.[0];
      return {
        openOffers: totals?.openOffers ?? 0,
        salary: totals ? salarySampleOf(totals) : { median: null, sampleSize: 0 },
        contracts: (result?.contracts ?? []).map((row: Document) => ({
          category: String(row._id),
          count: row.count as number,
        })),
      };
    });
  }

  countPublishedSince(scope: MarketScope, since: Date): Promise<number> {
    return this.cache.get(`published:${scope.key}:${dayOf(since)}`, () =>
      this.offers.countDocuments({ ...scopeMatch(scope), 'payload.dateCreation': { $gte: since.toISOString() } }),
    );
  }

  countClosedSince(scope: MarketScope, since: Date): Promise<number> {
    return this.cache.get(`closed:${scope.key}:${dayOf(since)}`, () =>
      this.offers.countDocuments({ ...scopeMatch(scope), status: 'closed', closedAt: { $gte: since } }),
    );
  }

  topJobs(scope: MarketScope, since: Date, limit: number): Promise<JobStats[]> {
    return this.cache.get(`topJobs:${scope.key}:${dayOf(since)}:${limit}`, async () => {
      const rows = await this.offers.aggregate(topJobsPipeline(scope, since, limit)).toArray();
      return rows.map((row) => ({
        romeCode: String(row._id),
        romeLabel: typeof row.romeLabel === 'string' ? row.romeLabel : null,
        openOffers: row.openOffers as number,
        newOffers: row.newOffers as number,
        salary: salarySampleOf(row),
      }));
    });
  }

  monthlySalaries(scope: MarketScope, fromMonth: string): Promise<MonthStats[]> {
    return this.cache.get(`months:${scope.key}:${fromMonth}`, async () => {
      const rows = await this.offers.aggregate(monthlySalariesPipeline(scope, fromMonth)).toArray();
      return rows.map((row) => ({ month: String(row._id), offers: row.offers as number, salary: salarySampleOf(row) }));
    });
  }

  regions(scope: MarketScope): Promise<RegionStats[]> {
    return this.cache.get(`regions:${scope.key}`, async () => {
      const rows = await this.offers.aggregate(regionsPipeline(scope)).toArray();
      return rows.map((row) => ({
        regionCode: typeof row._id === 'string' ? row._id : null,
        regionName: typeof row.regionName === 'string' ? row.regionName : null,
        openOffers: row.openOffers as number,
        salary: salarySampleOf(row),
      }));
    });
  }

  romeLabel(romeCode: string): Promise<string | null> {
    return this.cache.get(`romeLabel:${romeCode}`, async () => {
      const offer = await this.offers.findOne(
        { 'payload.romeCode': romeCode, 'payload.romeLibelle': { $type: 'string' } },
        { projection: { 'payload.romeLibelle': 1 } },
      );
      return (offer?.payload?.romeLibelle as string | undefined) ?? null;
    });
  }

  romeReferential(): Promise<RomeReferentialNode[]> {
    return this.cache.get('romeReferential', async () => {
      const rows = await this.romeReferentialNodes
        .find({}, { projection: { _id: 0, code: 1, level: 1, label: 1 } })
        .toArray();
      return rows
        .filter((row) => typeof row.code === 'string' && typeof row.label === 'string')
        .map((row) => ({ code: row.code as string, level: row.level as RomeReferentialNode['level'], label: row.label as string }));
    });
  }

  openOffersByRome(): Promise<RomeOfferCount[]> {
    return this.cache.get('openOffersByRome', async () => {
      const rows = await this.offers.aggregate(openOffersByRomePipeline()).toArray();
      return rows.map((row) => ({
        romeCode: String(row._id),
        romeLabel: typeof row.romeLabel === 'string' ? row.romeLabel : null,
        openOffers: row.openOffers as number,
      }));
    });
  }

  jobSheet(romeCode: string): Promise<JobSheet | null> {
    return this.cache.get(`jobSheet:${romeCode}`, async () => {
      const row = await this.romeJobSheets.findOne({ _id: romeCode });
      return row === null ? null : toJobSheet(row);
    });
  }

  ftMarketCouples(romeCode: string): Promise<FtMarketCouple[]> {
    return this.cache.get(`ftMarket:${romeCode}`, async () => {
      const rows = await this.ftMarket
        .find({ romeCode }, { projection: { departementCode: 1, departementName: 1, romeCode: 1, latestPeriod: 1, latest: 1 } })
        .toArray();
      return rows.filter((row) => typeof row.departementCode === 'string').map(toFtMarketCouple);
    });
  }

  ftMarketSeries(romeCode: string): Promise<FtMarketCoupleSeries[]> {
    return this.cache.get(`ftMarketSeries:${romeCode}`, async () => {
      const rows = await this.ftMarket
        .find({ romeCode }, { projection: { departementCode: 1, departementName: 1, series: 1 } })
        .toArray();
      return rows.filter((row) => typeof row.departementCode === 'string').map(toFtMarketSeries);
    });
  }

  hiringCompanies(romeCode: string): Promise<HiringCompaniesCouple[]> {
    return this.cache.get(`hiringCompanies:${romeCode}`, async () => {
      const rows = await this.hiringCompaniesCollection
        .find({ romeCode, status: 'ok' }, { projection: { departementCode: 1, departementName: 1, romeCode: 1, companies: 1, publishers: 1, openOffers: 1, fetchedAt: 1 } })
        .toArray();
      return rows
        .filter((row) => typeof row.departementCode === 'string' && typeof row.companies === 'number' && row.fetchedAt instanceof Date)
        .map((row) => ({
          departementCode: row.departementCode as string,
          departementName: textOf(row.departementName),
          romeCode: String(row.romeCode),
          companies: row.companies as number,
          publishers: numberOf(row.publishers) ?? 0,
          openOffers: numberOf(row.openOffers) ?? 0,
          fetchedOn: (row.fetchedAt as Date).toISOString().slice(0, 10),
        }));
    });
  }

  jobAccess(romeCode: string): Promise<JobAccessCouple[]> {
    return this.cache.get(`jobAccess:${romeCode}`, async () => {
      const rows = await this.jobAccessCollection
        .find({ romeCode, status: 'ok' }, { projection: { departementCode: 1, departementName: 1, romeCode: 1, latestPeriod: 1, latest: 1 } })
        .toArray();
      return rows.filter((row) => typeof row.departementCode === 'string').map(toJobAccessCouple);
    });
  }

  latestJobProfile(romeCode: string): Promise<JobProfileSnapshot | null> {
    return this.cache.get(`jobProfile:${romeCode}`, () => this.findJobProfile({ romeCode }));
  }

  jobProfileOnOrBefore(romeCode: string, day: string): Promise<JobProfileSnapshot | null> {
    return this.cache.get(`jobProfile:${romeCode}:${day}`, () => this.findJobProfile({ romeCode, date: { $lte: day } }));
  }

  jobSkillsCatalog(): Promise<JobSkills[]> {
    return this.cache.get('jobSkillsCatalog', async () => {
      const rows = await this.romeJobSheets
        .find({ detailsSeenAt: { $ne: null }, obsolete: { $ne: true } }, { projection: { label: 1, regulated: 1, keySkills: 1 } })
        .toArray();
      return rows.map((row) => ({
        romeCode: String(row._id),
        label: typeof row.label === 'string' ? row.label : String(row._id),
        regulated: row.regulated === true,
        skills: documentsOf(row.keySkills)
          .map((item) => item.label)
          .filter((label): label is string => typeof label === 'string'),
      }));
    });
  }

  private async findJobProfile(filter: Document): Promise<JobProfileSnapshot | null> {
    const row = await this.jobProfiles.findOne(filter, { sort: { date: -1 } });
    return row === null ? null : toJobProfile(row);
  }
}

function toJobProfile(row: Document): JobProfileSnapshot {
  const offersWith: Document = row.offersWith ?? {};
  const items: Document = row.items ?? {};
  const byKind = <T>(pick: (kind: ProfileKind) => T) =>
    Object.fromEntries(PROFILE_KINDS.map((kind) => [kind, pick(kind)])) as Record<ProfileKind, T>;
  return {
    romeCode: String(row.romeCode),
    date: String(row.date),
    openOffers: numberOf(row.openOffers) ?? 0,
    offersWith: byKind((kind) => numberOf(offersWith[kind]) ?? 0),
    items: byKind((kind) => documentsOf(items[kind]).filter(isProfileItem).map(toProfileItem)),
  };
}

function isProfileItem(item: Document): boolean {
  return typeof item.key === 'string' && typeof item.label === 'string' && typeof item.offers === 'number';
}

function toProfileItem(item: Document): ProfileItem {
  return { key: item.key as string, label: item.label as string, offers: item.offers as number, required: numberOf(item.required) ?? 0 };
}

function toFtMarketCouple(row: Document): FtMarketCouple {
  const latest: Document = row.latest ?? {};
  return {
    departementCode: row.departementCode as string,
    departementName: textOf(row.departementName),
    romeCode: String(row.romeCode),
    period: textOf(row.latestPeriod),
    offersAll: numberOf(latest.offersAll),
    offersFt: numberOf(latest.offersFt),
    jobseekersAbc: numberOf(latest.jobseekersAbc),
    jobseekersA: numberOf(latest.jobseekersA),
  };
}

function toFtMarketSeries(row: Document): FtMarketCoupleSeries {
  return {
    departementCode: row.departementCode as string,
    departementName: textOf(row.departementName),
    points: documentsOf(row.series)
      .filter((point) => typeof point.period === 'string')
      .map(
        (point): FtMarketPoint => ({
          period: point.period as string,
          offersAll: numberOf(point.offersAll),
          offersFt: numberOf(point.offersFt),
          offersAll12m: numberOf(point.offersAll12m),
          jobseekersAbc: numberOf(point.jobseekersAbc),
          jobseekersA: numberOf(point.jobseekersA),
        }),
      ),
  };
}

function toJobAccessCouple(row: Document): JobAccessCouple {
  const durations: Document = row.latest?.durations ?? {};
  return {
    departementCode: row.departementCode as string,
    departementName: textOf(row.departementName),
    romeCode: String(row.romeCode),
    period: textOf(row.latestPeriod),
    durations: Object.entries(durations)
      .filter(([, value]) => value !== null && typeof value === 'object')
      .map(([code, value]: [string, Document]) => ({
        code,
        label: textOf(value.label),
        count: numberOf(value.count),
        rate: numberOf(value.rate),
      })),
  };
}

function numberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toJobSheet(row: Document): JobSheet {
  const transitions: Document = row.transitions ?? {};
  return {
    code: String(row._id),
    label: typeof row.label === 'string' ? row.label : String(row._id),
    definition: textOf(row.definition),
    access: textOf(row.access),
    appellations: stringsOf(row.appellations),
    executive: row.executive === true,
    regulated: row.regulated === true,
    transitions: {
      ecological: transitions.ecological === true,
      digital: transitions.digital === true,
      demographic: transitions.demographic === true,
    },
    keySkills: documentsOf(row.keySkills)
      .filter((item) => typeof item.label === 'string')
      .map((item) => ({ kind: textOf(item.kind), label: item.label as string })),
    workContexts: documentsOf(row.workContexts)
      .filter((item) => typeof item.label === 'string')
      .map((item) => ({ category: textOf(item.category), label: item.label as string })),
    interests: stringsOf(row.interests),
    themes: stringsOf(row.themes),
    seenAt: dateOf(row.seenAt),
    detailsSeenAt: dateOf(row.detailsSeenAt),
  };
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function stringsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function documentsOf(value: unknown): Document[] {
  return Array.isArray(value) ? value.filter((item): item is Document => typeof item === 'object' && item !== null) : [];
}

function dateOf(value: unknown): Date | null {
  return value instanceof Date ? value : null;
}

/**
 * La fenêtre « depuis » glisse à chaque milliseconde : la clé de cache n'en
 * garde que le jour, sinon aucun appel ne retrouverait le précédent. Les
 * comptes peuvent donc dater de 10 minutes au plus (`MARKET_CACHE_TTL_MS`).
 */
function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}
