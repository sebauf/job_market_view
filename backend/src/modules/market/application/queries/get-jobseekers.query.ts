import { Injectable } from '@nestjs/common';
import { RomeCode } from 'src/shared/domain/rome-code';
import { FtMarketCouple, jobseekersPerOffer, latestPeriod, MIN_OFFERS_FOR_RATIO, periodLabel } from '../../domain/ft-market';
import { MarketReadModel } from '../ports/market.read-model';

export interface JobseekersFigures {
  offersAll: number;
  offersFt: number;
  jobseekersAbc: number;
  jobseekersA: number;
  /** Demandeurs A, B, C par offre ; `null` sous `minOffersForRatio` offres. */
  jobseekersPerOffer: number | null;
}

export interface JobseekersDepartementView extends JobseekersFigures {
  departementCode: string;
  departementName: string;
}

export interface JobseekersBreakdown {
  romeCode: string;
  /** Dernier trimestre publié (`2026T2`), `null` tant que rien n'a été collecté. */
  period: string | null;
  periodLabel: string | null;
  minOffersForRatio: number;
  /** Somme des départements où nos offres ont vu ce métier (pas la France entière). */
  total: JobseekersFigures | null;
  departements: JobseekersDepartementView[];
}

/**
 * Offres et demandeurs d'emploi d'un métier par département, au dernier
 * trimestre publié par France Travail. Les couples restés à un trimestre plus
 * ancien (relecture en cours après une publication) sont écartés, pour ne pas
 * mélanger deux trimestres.
 */
@Injectable()
export class GetJobseekersQuery {
  constructor(private readonly market: MarketReadModel) {}

  async execute(input: { rome?: unknown }): Promise<JobseekersBreakdown> {
    const rome = RomeCode.create(input.rome);
    const couples = await this.market.ftMarketCouples(rome.value);
    const period = latestPeriod(couples.map((couple) => couple.period));
    const current = couples.filter((couple) => period !== null && couple.period === period);
    const departements = current
      .map((couple) => ({
        departementCode: couple.departementCode,
        departementName: couple.departementName ?? couple.departementCode,
        ...figures([couple]),
      }))
      .sort((a, b) => b.jobseekersAbc - a.jobseekersAbc || b.offersAll - a.offersAll);
    return {
      romeCode: rome.value,
      period,
      periodLabel: period === null ? null : periodLabel(period),
      minOffersForRatio: MIN_OFFERS_FOR_RATIO,
      total: current.length === 0 ? null : figures(current),
      departements,
    };
  }
}

function figures(couples: FtMarketCouple[]): JobseekersFigures {
  const sum = (pick: (couple: FtMarketCouple) => number | null) =>
    couples.reduce((total, couple) => total + (pick(couple) ?? 0), 0);
  const offersAll = sum((couple) => couple.offersAll);
  const jobseekersAbc = sum((couple) => couple.jobseekersAbc);
  return {
    offersAll,
    offersFt: sum((couple) => couple.offersFt),
    jobseekersAbc,
    jobseekersA: sum((couple) => couple.jobseekersA),
    jobseekersPerOffer: jobseekersPerOffer(offersAll, jobseekersAbc),
  };
}
