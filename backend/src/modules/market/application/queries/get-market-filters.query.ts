import { Injectable } from '@nestjs/common';
import { CONTRACT_CATEGORIES, CONTRACT_CATEGORY_LABELS } from 'src/shared/domain/contract-category';
import { MarketScope } from '../../domain/market-scope';
import { SALARY_FILTER_STEPS } from '../../domain/salary-policy';
import { MarketReadModel } from '../ports/market.read-model';
import { isoOrNull } from './market.views';

export interface MarketFilters {
  dataAsOf: string | null;
  /** Régions qui ont au moins une offre ouverte, par ordre alphabétique. */
  regions: { code: string; name: string }[];
  contracts: { category: string; label: string }[];
  /** Paliers du filtre de salaire (euros brut annuel temps plein), croissants. */
  salarySteps: number[];
}

/**
 * Valeurs proposées dans les filtres de l'app, et date des données (mention
 * de la source sur chaque écran). Le frontend ne connaît aucune liste en dur.
 */
@Injectable()
export class GetMarketFiltersQuery {
  constructor(private readonly market: MarketReadModel) {}

  async execute(): Promise<MarketFilters> {
    const [regions, scans] = await Promise.all([this.market.regions(MarketScope.all()), this.market.scanDates()]);
    return {
      dataAsOf: isoOrNull(scans.latestComplete),
      regions: regions
        .filter((region): region is typeof region & { regionCode: string } => region.regionCode !== null)
        .map((region) => ({ code: region.regionCode, name: region.regionName ?? region.regionCode }))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
      contracts: CONTRACT_CATEGORIES.map((category) => ({ category, label: CONTRACT_CATEGORY_LABELS[category] })),
      salarySteps: [...SALARY_FILTER_STEPS],
    };
  }
}
