import { Injectable } from '@nestjs/common';
import { SALARY_FILTER_STEPS } from 'src/modules/market/domain/salary-policy';
import { OfferSearch, OfferSearchInput } from '../../domain/offer-search';
import { OfferFacetsView, OfferReadModel } from '../ports/offer.read-model';

/**
 * Nombre d'offres que donnerait chaque choix des filtres de l'app, les autres
 * filtres restant tels quels. Mêmes paramètres que la recherche ; la page est
 * ignorée. Les paliers de salaire sont ceux que l'app propose.
 */
@Injectable()
export class GetOfferFacetsQuery {
  constructor(private readonly offers: OfferReadModel) {}

  execute(input: OfferSearchInput): Promise<OfferFacetsView> {
    return this.offers.facets(OfferSearch.create(input), SALARY_FILTER_STEPS);
  }
}
