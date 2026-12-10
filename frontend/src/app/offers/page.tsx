import { ActiveFilterChips } from '@/components/ActiveFilterChips';
import { OfferCard } from '@/components/OfferCard';
import { OfferFilters } from '@/components/OfferFilters';
import { Pagination } from '@/components/Pagination';
import { SourceNote } from '@/components/SourceNote';
import { getFilters, getJobTree, searchOffers } from '@/lib/api';
import { formatCount } from '@/lib/format';
import { romeLabels } from '@/lib/job-tree';
import { buildOfferQueryString, parseOfferListParams, type RawSearchParams } from '@/lib/search-params';

/** Recherche dans les offres ouvertes, les plus récentes d'abord. */
export default async function OffersPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const params = parseOfferListParams(await searchParams);
  const [result, filters, tree] = await Promise.all([
    searchOffers(buildOfferQueryString(params)),
    getFilters(),
    getJobTree(),
  ]);

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <h1 className="text-xl font-bold">Offres ouvertes</h1>
      <OfferFilters params={params} filters={filters} tree={tree} />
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
      <SourceNote dataAsOf={filters.dataAsOf} />
    </main>
  );
}
