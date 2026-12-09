import type { MarketFilters } from '@/lib/api';
import type { OfferListParams } from '@/lib/search-params';

/**
 * Filtres de la liste d'offres : un simple formulaire GET vers `/offers`. Pas
 * de JavaScript client — l'URL porte la recherche, se partage et revient avec
 * le bouton « précédent ». La page repart à 1 à chaque nouvelle recherche.
 */
export function OfferFilters({ params, filters }: { params: OfferListParams; filters: MarketFilters }) {
  const field = 'w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground';
  return (
    <form method="get" action="/offers" role="search" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <label className="col-span-2">
        <span className="sr-only">Métier, intitulé ou entreprise</span>
        <input
          type="search"
          name="q"
          defaultValue={params.q ?? ''}
          placeholder="Métier, intitulé, entreprise…"
          maxLength={100}
          className={field}
        />
      </label>
      <label>
        <span className="sr-only">Région</span>
        <select name="region" defaultValue={params.region ?? ''} className={field}>
          <option value="">Toute la France</option>
          {filters.regions.map((region) => (
            <option key={region.code} value={region.code}>
              {region.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="sr-only">Type de contrat</span>
        <select name="contract" defaultValue={params.contract ?? ''} className={field}>
          <option value="">Tous contrats</option>
          {filters.contracts.map((contract) => (
            <option key={contract.category} value={contract.category}>
              {contract.label}
            </option>
          ))}
        </select>
      </label>
      {params.rome !== null && <input type="hidden" name="rome" value={params.rome} />}
      <button
        type="submit"
        className="col-span-2 sm:col-span-4 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover"
      >
        Rechercher
      </button>
    </form>
  );
}
