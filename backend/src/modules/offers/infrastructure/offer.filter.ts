import { Filter } from 'mongodb';
import { OfferSearch } from '../domain/offer-search';
import { OfferDocument } from './offer.document';

/** Filtre MongoDB d'une recherche : offres ouvertes seulement, critères en ET. */
export function offerSearchFilter(search: OfferSearch): Filter<OfferDocument> {
  const filter: Filter<OfferDocument> = { status: 'open' };
  // $text exige l'index texte `offers_text` (cf. shared/infrastructure/mongo/indexes.ts).
  if (search.text !== null) filter.$text = { $search: search.text };
  if (search.romeCode !== null) filter['payload.romeCode'] = search.romeCode.value;
  if (search.regionCode !== null) filter['normalized.location.regionCode'] = search.regionCode.value;
  if (search.contract !== null) filter['normalized.contract.category'] = search.contract;
  return filter;
}
