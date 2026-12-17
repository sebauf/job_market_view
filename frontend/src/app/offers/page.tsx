import { ActiveFilterChips } from '@/components/ActiveFilterChips';
import { AskForm } from '@/components/AskForm';
import { OfferCard } from '@/components/OfferCard';
import { OfferFilters } from '@/components/OfferFilters';
import { Pagination } from '@/components/Pagination';
import { SourceNote } from '@/components/SourceNote';
import { getFilters, getJobTree, getOfferFacets, searchOffers } from '@/lib/api';
import { formatCount } from '@/lib/format';
import { romeLabels } from '@/lib/job-tree';
import { OFFER_SOURCES } from '@/lib/offer-sources';
import {
  buildOfferQueryString,
  parseAskParams,
  parseOfferListParams,
  type RawSearchParams,
} from '@/lib/search-params';

/** Recherche dans les offres ouvertes, les plus récentes d'abord. */
export default async function OffersPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const params = parseOfferListParams(raw);
  const { page: _page, ...criteria } = params;
  const [result, filters, tree, facets] = await Promise.all([
    searchOffers(buildOfferQueryString(params)),
    getFilters(),
    getJobTree(),
    // Les nombres des filtres sont un plus : s'ils échouent, la liste s'affiche sans eux.
    getOfferFacets(buildOfferQueryString(criteria)).catch(() => null),
  ]);

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <h1 className="text-xl font-bold">Offres ouvertes</h1>
      <AskForm ask={parseAskParams(raw)} />
      <OfferFilters params={params} filters={filters} tree={tree} facets={facets} />
      <ActiveFilterChips params={params} labels={romeLabels(tree)} />

      <p className="text-sm text-muted" aria-live="polite">
        {formatCount(result.total)} offre{result.total > 1 ? 's' : ''}
      </p>

      {result.items.length > 0 ? (
        <ul className="space-y-2">
          {result.items.map((offer) => (
            <OfferCard key={offer.id} offer={offer} />
          ))}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-muted">Aucune offre ne correspond. Élargissez la recherche.</p>
      )}

      <Pagination basePath="/offers" params={{ ...params, page: result.page }} pageCount={result.pageCount} />
      <SourceNote dataAsOf={filters.dataAsOf} sources={OFFER_SOURCES.map((source) => source.code)} />
    </main>
  );
}
