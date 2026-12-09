import { Injectable } from '@nestjs/common';
import { MAX_PAGE, OfferSearch, OfferSearchInput } from '../../domain/offer-search';
import { OfferReadModel, OfferSummaryView } from '../ports/offer.read-model';

export interface OfferSearchResult {
  items: OfferSummaryView[];
  total: number;
  page: number;
  pageSize: number;
  /** Pages réellement accessibles : plafonné à `MAX_PAGE`, même si `total` en promet plus. */
  pageCount: number;
}

/** Recherche dans les offres ouvertes, les plus récentes d'abord. */
@Injectable()
export class SearchOffersQuery {
  constructor(private readonly offers: OfferReadModel) {}

  async execute(input: OfferSearchInput): Promise<OfferSearchResult> {
    const search = OfferSearch.create(input);
    const { items, total } = await this.offers.search(search);
    return {
      items,
      total,
      page: search.page,
      pageSize: search.pageSize,
      pageCount: Math.min(Math.ceil(total / search.pageSize), MAX_PAGE),
    };
  }
}
