import { Injectable } from '@nestjs/common';
import { MarketScope } from '../../domain/market-scope';
import { MarketReadModel } from '../ports/market.read-model';
import { SalaryView, toSalaryView } from './market.views';

/**
 * Libellé des offres sans région : lieu donné au niveau national, à
 * l'étranger, ou trop vague pour être rattaché (cf. `normalized.location.level`).
 */
export const NO_REGION_LABEL = 'Sans région précise';

export interface RegionView {
  regionCode: string | null;
  regionName: string;
  openOffers: number;
  salary: SalaryView;
}

export interface RegionBreakdown {
  romeCode: string | null;
  regions: RegionView[];
}

/** Offres ouvertes et salaire médian par région, pour un métier ou tous. */
@Injectable()
export class GetRegionsQuery {
  constructor(private readonly market: MarketReadModel) {}

  async execute(input: { rome?: unknown }): Promise<RegionBreakdown> {
    const scope = MarketScope.create({ rome: input.rome });
    const regions = await this.market.regions(scope);
    return {
      romeCode: scope.romeCode?.value ?? null,
      regions: [...regions]
        .sort((a, b) => b.openOffers - a.openOffers)
        .map((region) => ({
          regionCode: region.regionCode,
          regionName: region.regionCode === null ? NO_REGION_LABEL : (region.regionName ?? region.regionCode),
          openOffers: region.openOffers,
          salary: toSalaryView(region.salary),
        })),
    };
  }
}
