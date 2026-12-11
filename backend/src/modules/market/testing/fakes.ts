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
import { JobProfileSnapshot } from '../domain/job-profile';
import { JobSheet } from '../domain/job-sheet';
import { RomeOfferCount, RomeReferentialNode } from '../domain/job-tree';
import { MarketScope } from '../domain/market-scope';

export interface FakeMarketData {
  scans: ScanDates;
  stock: OpenStockStats;
  publishedSince: number;
  closedSince: number;
  jobs: JobStats[];
  months: MonthStats[];
  regions: RegionStats[];
  romeLabels: Record<string, string>;
  referential: RomeReferentialNode[];
  romeCounts: RomeOfferCount[];
  jobSheets: JobSheet[];
  ftMarket: FtMarketCouple[];
  ftSeries: (FtMarketCoupleSeries & { romeCode: string })[];
  hiringCompanies: HiringCompaniesCouple[];
  jobAccess: JobAccessCouple[];
  jobProfiles: JobProfileSnapshot[];
}

/** Photographie du profil des offres de M1805, 200 offres ouvertes ; `overrides` remplace les champs de premier niveau. */
export function jobProfile(overrides: Partial<JobProfileSnapshot> = {}): JobProfileSnapshot {
  return {
    romeCode: 'M1805',
    date: '2026-12-11',
    openOffers: 200,
    offersWith: { skills: 150, qualities: 120, licences: 20, languages: 40, schedules: 180, experience: 200 },
    items: {
      skills: [
        { key: '1', label: 'Concevoir une application web', offers: 100, required: 60 },
        { key: '2', label: 'Rédiger des tests', offers: 50, required: 10 },
      ],
      qualities: [{ key: 'autonomie', label: 'Autonomie', offers: 90, required: 0 }],
      licences: [],
      languages: [{ key: 'anglais', label: 'Anglais', offers: 40, required: 20 }],
      schedules: [{ key: 'travail en journee', label: 'Travail en journée', offers: 170, required: 0 }],
      experience: [{ key: 'beginner', label: 'Débutant accepté', offers: 80, required: 0 }],
    },
    ...overrides,
  };
}

export function ftMarketCouple(overrides: Partial<FtMarketCouple> = {}): FtMarketCouple {
  return {
    departementCode: '75',
    departementName: 'Paris',
    romeCode: 'M1805',
    period: '2026T2',
    offersAll: 2440,
    offersFt: 30,
    jobseekersAbc: 370,
    jobseekersA: 260,
    ...overrides,
  };
}

/** Point trimestriel France Travail ; `overrides` remplace les effectifs. */
export function ftMarketPoint(period: string, overrides: Partial<FtMarketPoint> = {}): FtMarketPoint {
  return { period, offersAll: 1000, offersFt: 300, offersAll12m: 4000, jobseekersAbc: 2000, jobseekersA: 1500, ...overrides };
}

/** Série d'un couple, un point par trimestre de `periods`. */
export function ftMarketSeries(
  departementCode: string,
  periods: string[],
  romeCode = 'M1805',
): FtMarketCoupleSeries & { romeCode: string } {
  return { romeCode, departementCode, departementName: null, points: periods.map((period) => ftMarketPoint(period)) };
}

export function hiringCompaniesCouple(overrides: Partial<HiringCompaniesCouple> = {}): HiringCompaniesCouple {
  return {
    departementCode: '75',
    departementName: 'Paris',
    romeCode: 'M1805',
    companies: 420,
    publishers: 85,
    openOffers: 1200,
    fetchedOn: '2026-12-10',
    ...overrides,
  };
}

/** Accès à l'emploi d'un couple : 120 retours en emploi de plus d'un mois, 40 %. */
export function jobAccessCouple(overrides: Partial<JobAccessCouple> = {}): JobAccessCouple {
  return {
    departementCode: '75',
    departementName: 'Paris',
    romeCode: 'M1805',
    period: '2025T4',
    durations: [
      { code: 'SUP1M', label: 'Emploi > 1 mois', count: 120, rate: 40 },
      { code: 'DURABLE', label: 'Emploi durable (> 6 mois)', count: 60, rate: 20 },
    ],
    ...overrides,
  };
}

export function m1805Sheet(): JobSheet {
  return {
    code: 'M1805',
    label: 'Développeur / Développeuse informatique',
    definition: 'Conçoit et développe des applications.\nRéalise les tests.',
    access: 'Accessible avec un Bac + 2 à Bac + 5 en informatique.',
    appellations: ['Développeur / Développeuse IOT'],
    executive: true,
    regulated: false,
    transitions: { ecological: false, digital: true, demographic: false },
    keySkills: [
      { kind: 'COMPETENCE-DETAILLEE', label: 'Concevoir une application web' },
      { kind: 'SAVOIR', label: 'Anglais technique' },
    ],
    workContexts: [
      { category: 'CONDITIONS_TRAVAIL', label: 'Possibilité de télétravail' },
      { category: 'HORAIRE_ET_DUREE_TRAVAIL', label: 'Travail en horaires de bureau' },
      { category: 'CONDITIONS_TRAVAIL', label: 'Station assise prolongée' },
    ],
    interests: ["J'ai le souci du détail"],
    themes: ["Métiers de l'ingénierie"],
    seenAt: new Date('2026-12-11T02:40:00Z'),
    detailsSeenAt: new Date('2026-12-10T02:45:00Z'),
  };
}

export function defaultMarketData(): FakeMarketData {
  return {
    scans: { first: new Date('2026-11-20T02:00:00Z'), latestComplete: new Date('2026-12-09T02:00:00Z') },
    stock: {
      openOffers: 200,
      salary: { median: 26_500, sampleSize: 120 },
      contracts: [
        { category: 'cdd', count: 50 },
        { category: 'cdi', count: 150 },
      ],
    },
    publishedSince: 40,
    closedSince: 12,
    jobs: [
      { romeCode: 'K2304', romeLabel: 'Agent de tri', openOffers: 80, newOffers: 10, salary: { median: 23_000, sampleSize: 50 } },
      { romeCode: 'D1102', romeLabel: 'Boulanger', openOffers: 20, newOffers: 2, salary: { median: 25_000, sampleSize: 5 } },
    ],
    months: [{ month: '2026-12', offers: 30, salary: { median: 27_000, sampleSize: 30 } }],
    regions: [
      { regionCode: '84', regionName: 'Auvergne-Rhône-Alpes', openOffers: 50, salary: { median: 27_000, sampleSize: 40 } },
      { regionCode: null, regionName: null, openOffers: 10, salary: { median: null, sampleSize: 0 } },
      { regionCode: '11', regionName: 'Île-de-France', openOffers: 90, salary: { median: 31_000, sampleSize: 70 } },
    ],
    romeLabels: { K2304: 'Agent de tri' },
    referential: [
      { code: 'K', level: 'grand_domaine', label: 'Services à la personne et à la collectivité' },
      { code: 'K23', level: 'domaine', label: 'Propreté et environnement urbain' },
      { code: 'K2304', level: 'metier', label: 'Revalorisation de produits industriels' },
    ],
    romeCounts: [
      { romeCode: 'K2304', romeLabel: 'Agent de tri', openOffers: 80 },
      { romeCode: 'D1102', romeLabel: 'Boulanger', openOffers: 20 },
    ],
    jobSheets: [m1805Sheet()],
    jobProfiles: [jobProfile()],
    ftMarket: [
      ftMarketCouple(),
      ftMarketCouple({ departementCode: '69', departementName: 'Rhône', offersAll: 20, offersFt: 10, jobseekersAbc: 200, jobseekersA: 150 }),
      ftMarketCouple({ departementCode: '13', departementName: 'Bouches-du-Rhône', period: '2026T1', offersAll: 500 }),
    ],
    jobAccess: [
      jobAccessCouple(),
      jobAccessCouple({
        departementCode: '69',
        departementName: 'Rhône',
        durations: [{ code: 'SUP1M', label: 'Emploi > 1 mois', count: 30, rate: 60 }],
      }),
    ],
    hiringCompanies: [
      hiringCompaniesCouple(),
      hiringCompaniesCouple({ departementCode: '69', departementName: 'Rhône', companies: 130, publishers: 40, openOffers: 300 }),
    ],
    ftSeries: [
      ftMarketSeries('75', ['2025T1', '2025T2', '2025T3', '2025T4', '2026T1', '2026T2']),
      ftMarketSeries('69', ['2025T1', '2025T2', '2025T3', '2025T4', '2026T1', '2026T2']),
    ],
  };
}

/** Double du port : renvoie des chiffres fixes et note les arguments reçus. */
export class FakeMarketReadModel extends MarketReadModel {
  readonly calls: { method: string; scope: string; since?: string; extra?: unknown }[] = [];

  constructor(private readonly data: FakeMarketData = defaultMarketData()) {
    super();
  }

  async scanDates(): Promise<ScanDates> {
    return this.data.scans;
  }

  async openStock(scope: MarketScope): Promise<OpenStockStats> {
    this.calls.push({ method: 'openStock', scope: scope.key });
    return this.data.stock;
  }

  async countPublishedSince(scope: MarketScope, since: Date): Promise<number> {
    this.calls.push({ method: 'countPublishedSince', scope: scope.key, since: since.toISOString() });
    return this.data.publishedSince;
  }

  async countClosedSince(scope: MarketScope, since: Date): Promise<number> {
    this.calls.push({ method: 'countClosedSince', scope: scope.key, since: since.toISOString() });
    return this.data.closedSince;
  }

  async topJobs(scope: MarketScope, since: Date, limit: number): Promise<JobStats[]> {
    this.calls.push({ method: 'topJobs', scope: scope.key, since: since.toISOString(), extra: limit });
    return this.data.jobs.slice(0, limit);
  }

  async monthlySalaries(scope: MarketScope, fromMonth: string): Promise<MonthStats[]> {
    this.calls.push({ method: 'monthlySalaries', scope: scope.key, extra: fromMonth });
    return this.data.months;
  }

  async regions(scope: MarketScope): Promise<RegionStats[]> {
    this.calls.push({ method: 'regions', scope: scope.key });
    return this.data.regions;
  }

  async romeLabel(romeCode: string): Promise<string | null> {
    return this.data.romeLabels[romeCode] ?? null;
  }

  async romeReferential(): Promise<RomeReferentialNode[]> {
    return this.data.referential;
  }

  async openOffersByRome(): Promise<RomeOfferCount[]> {
    return this.data.romeCounts;
  }

  async ftMarketCouples(romeCode: string): Promise<FtMarketCouple[]> {
    return this.data.ftMarket.filter((couple) => couple.romeCode === romeCode);
  }

  async ftMarketSeries(romeCode: string): Promise<FtMarketCoupleSeries[]> {
    return this.data.ftSeries.filter((series) => series.romeCode === romeCode);
  }

  async hiringCompanies(romeCode: string): Promise<HiringCompaniesCouple[]> {
    return this.data.hiringCompanies.filter((couple) => couple.romeCode === romeCode);
  }

  async jobAccess(romeCode: string): Promise<JobAccessCouple[]> {
    return this.data.jobAccess.filter((couple) => couple.romeCode === romeCode);
  }

  async latestJobProfile(romeCode: string): Promise<JobProfileSnapshot | null> {
    return this.profilesOf(romeCode).at(-1) ?? null;
  }

  async jobProfileOnOrBefore(romeCode: string, day: string): Promise<JobProfileSnapshot | null> {
    return this.profilesOf(romeCode).filter((profile) => profile.date <= day).at(-1) ?? null;
  }

  async jobSkillsCatalog(): Promise<JobSkills[]> {
    return this.data.jobSheets
      .filter((sheet) => sheet.detailsSeenAt !== null)
      .map((sheet) => ({ romeCode: sheet.code, label: sheet.label, regulated: sheet.regulated, skills: sheet.keySkills.map((skill) => skill.label) }));
  }

  private profilesOf(romeCode: string): JobProfileSnapshot[] {
    return this.data.jobProfiles.filter((profile) => profile.romeCode === romeCode).sort((a, b) => a.date.localeCompare(b.date));
  }

  async jobSheet(romeCode: string): Promise<JobSheet | null> {
    return this.data.jobSheets.find((sheet) => sheet.code === romeCode) ?? null;
  }
}
