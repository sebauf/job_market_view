import { Injectable } from '@nestjs/common';
import { DepartementCode } from 'src/shared/domain/departement-code';
import { RomeCode } from 'src/shared/domain/rome-code';
import { FtMarketCouple, jobseekersPerOffer, latestPeriod } from '../../domain/ft-market';
import { findBridges, MAX_BRIDGES, MIN_SHARED_SKILLS, MIN_SIMILARITY } from '../../domain/job-bridges';
import { publishableMedian } from '../../domain/salary-policy';
import { DailyStatsReadModel, DailyStatsRow } from '../ports/daily-stats.read-model';
import { MarketReadModel } from '../ports/market.read-model';

/** Chiffres d'un métier dans le périmètre choisi (France ou département). */
export interface JobFigures {
  /** Offres ouvertes à la dernière photographie ; 0 si le métier n'y figure pas. */
  openOffers: number;
  /** Salaire médian brut annuel ; `null` sous 30 offres à salaire exploitable. */
  salaryMedian: number | null;
  /** Demandeurs A, B, C par offre au dernier trimestre France Travail ; `null` sous 30 offres. */
  jobseekersPerOffer: number | null;
}

export interface BridgeView extends JobFigures {
  romeCode: string;
  label: string;
  regulated: boolean;
  similarity: number;
  sharedSkills: string[];
  /** Salaire médian de la passerelle moins celui du métier de départ ; `null` si l'un n'est pas publié. */
  salaryGap: number | null;
}

export interface JobBridgesView {
  romeCode: string;
  departementCode: string | null;
  /** Jour de la photographie des offres ; `null` avant la première. */
  date: string | null;
  /** Faux si la fiche ROME du métier n'est pas encore détaillée : aucune passerelle calculable. */
  detailed: boolean;
  source: JobFigures;
  minSharedSkills: number;
  minSimilarity: number;
  bridges: BridgeView[];
}

/**
 * Passerelles de reconversion : les métiers dont la fiche ROME partage le plus
 * de compétences principales avec celle du métier, et, pour chacun, offres
 * ouvertes, salaire médian et demandeurs par offre — en France ou dans un
 * département.
 */
@Injectable()
export class GetJobBridgesQuery {
  constructor(
    private readonly market: MarketReadModel,
    private readonly daily: DailyStatsReadModel,
  ) {}

  async execute(input: { rome?: unknown; departement?: unknown }): Promise<JobBridgesView> {
    const rome = RomeCode.create(input.rome).value;
    const departement = isBlank(input.departement) ? null : DepartementCode.create(input.departement).value;
    const [catalog, date] = await Promise.all([this.market.jobSkillsCatalog(), this.daily.latestDate()]);
    const source = catalog.find((job) => job.romeCode === rome);
    const bridges = source === undefined ? [] : findBridges(source, catalog);
    const rows = date === null ? [] : await this.daily.jobs(departement, date);
    const rowByRome = new Map(rows.map((row) => [row.romeCode, row]));
    const couples = await Promise.all([rome, ...bridges.map((bridge) => bridge.romeCode)].map((code) => this.market.ftMarketCouples(code)));
    const figuresOf = (code: string, index: number) => jobFigures(rowByRome.get(code) ?? null, couples[index], departement);
    const sourceFigures = figuresOf(rome, 0);
    return {
      romeCode: rome,
      departementCode: departement,
      date,
      detailed: source !== undefined,
      source: sourceFigures,
      minSharedSkills: MIN_SHARED_SKILLS,
      minSimilarity: MIN_SIMILARITY,
      bridges: bridges.slice(0, MAX_BRIDGES).map((bridge, index) => {
        const figures = figuresOf(bridge.romeCode, index + 1);
        return {
          ...bridge,
          ...figures,
          salaryGap:
            figures.salaryMedian === null || sourceFigures.salaryMedian === null
              ? null
              : figures.salaryMedian - sourceFigures.salaryMedian,
        };
      }),
    };
  }
}

/** Fonction pure : chiffres d'un métier à partir de sa ligne du jour et de ses couples France Travail. */
export function jobFigures(row: DailyStatsRow | null, couples: FtMarketCouple[], departement: string | null): JobFigures {
  const inScope = couples.filter((couple) => departement === null || couple.departementCode === departement);
  const period = latestPeriod(inScope.map((couple) => couple.period));
  const current = inScope.filter((couple) => period !== null && couple.period === period);
  const sum = (pick: (couple: FtMarketCouple) => number | null) => current.reduce((total, couple) => total + (pick(couple) ?? 0), 0);
  return {
    openOffers: row?.openOffers ?? 0,
    salaryMedian: row === null ? null : publishableMedian(row.salary.median, row.salary.sampleSize),
    jobseekersPerOffer:
      current.length === 0 ? null : jobseekersPerOffer(sum((couple) => couple.offersAll), sum((couple) => couple.jobseekersAbc)),
  };
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}
