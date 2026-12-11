import { Injectable } from '@nestjs/common';
import { RomeCode } from 'src/shared/domain/rome-code';
import { HIRING_COMPANIES_MIN_OPEN_OFFERS, HiringCompaniesCouple } from '../../domain/hiring-companies';
import { MarketReadModel } from '../ports/market.read-model';

export interface HiringCompaniesView {
  romeCode: string;
  minOpenOffers: number;
  /** Relevé La Bonne Boite le plus récent parmi les départements, `null` sans relevé. */
  fetchedOn: string | null;
  /**
   * Entreprises susceptibles de recruter, somme des départements relevés.
   * Les employeurs qui publient ne sont pas additionnés : une même entreprise
   * publie souvent dans plusieurs départements.
   */
  totalCompanies: number;
  departements: HiringCompaniesCouple[];
}

/**
 * Le marché caché d'un métier : par département, les entreprises que La
 * Bonne Boite juge susceptibles de recruter dans les 6 mois, à côté des
 * employeurs qui publient une offre chez nous. Seuls les départements d'au
 * moins `HIRING_COMPANIES_MIN_OPEN_OFFERS` offres ouvertes sont relevés.
 */
@Injectable()
export class GetHiringCompaniesQuery {
  constructor(private readonly market: MarketReadModel) {}

  async execute(input: { rome?: unknown }): Promise<HiringCompaniesView> {
    const rome = RomeCode.create(input.rome).value;
    const couples = await this.market.hiringCompanies(rome);
    const departements = [...couples].sort(
      (a, b) => b.companies - a.companies || a.departementCode.localeCompare(b.departementCode),
    );
    const fetchedOn = couples.map((couple) => couple.fetchedOn).sort().at(-1) ?? null;
    return {
      romeCode: rome,
      minOpenOffers: HIRING_COMPANIES_MIN_OPEN_OFFERS,
      fetchedOn,
      totalCompanies: couples.reduce((total, couple) => total + couple.companies, 0),
      departements,
    };
  }
}
