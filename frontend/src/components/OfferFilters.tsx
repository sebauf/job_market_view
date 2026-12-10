import Link from 'next/link';
import type { JobTree, MarketFilters } from '@/lib/api';
import { formatEuros } from '@/lib/format';
import { advancedFilterCount, buildOfferQueryString, type OfferListParams } from '@/lib/search-params';
import { JobTreePicker } from './JobTreePicker';

const SHEET_ID = 'offer-filters-sheet';

/**
 * Filtres de la liste d'offres : un simple formulaire GET vers `/offers`. Pas
 * de JavaScript client — l'URL porte la recherche, se partage et revient avec
 * le bouton « précédent ». La page repart à 1 à chaque nouvelle recherche.
 *
 * Les filtres avancés (métiers, salaire) vivent dans un **panneau qui monte
 * du bas de l'écran**, ouvert par le bouton « Filtres ». C'est un élément
 * `popover` natif (Chrome 114+, Safari 17+) : ouverture, fermeture par
 * « Échap » ou en touchant le fond, couche au-dessus de la barre de
 * navigation, sans une ligne de JavaScript. Il reste **dans** le formulaire :
 * ses cases et listes partent avec la recherche.
 */
export function OfferFilters({
  params,
  filters,
  tree,
}: {
  params: OfferListParams;
  filters: MarketFilters;
  tree: JobTree;
}) {
  const field = 'w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground';
  const advanced = advancedFilterCount(params);
  // « Effacer » du panneau : on garde texte, région et contrat, on retire métiers et salaire.
  const clearHref = `/offers${buildOfferQueryString({ q: params.q, region: params.region, contract: params.contract })}`;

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
      <button
        type="button"
        popoverTarget={SHEET_ID}
        className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground hover:border-ghost sm:col-span-2"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4">
          <path d="M3 5h14M6 10h8M9 15h2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        Filtres
        {advanced > 0 && (
          <span className="rounded-full bg-accent px-1.5 text-xs text-on-accent tabular-nums">
            {advanced}
            <span className="sr-only"> actifs</span>
          </span>
        )}
      </button>
      <button
        type="submit"
        className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover sm:col-span-2"
      >
        Rechercher
      </button>

      <div id={SHEET_ID} popover="auto" className="bottom-sheet" aria-labelledby={`${SHEET_ID}-title`}>
        <header className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 id={`${SHEET_ID}-title`} className="text-base font-bold">
            Filtres avancés
          </h2>
          <button
            type="button"
            popoverTarget={SHEET_ID}
            popoverTargetAction="hide"
            className="rounded-lg px-2 py-1 text-sm text-muted hover:text-foreground"
          >
            Fermer
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4">
          <fieldset>
            <legend className="text-sm font-semibold">Salaire</legend>
            <p className="mt-0.5 text-xs text-muted">
              Brut annuel, équivalent temps plein. Les offres sans salaire indiqué sont alors masquées.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label>
                <span className="text-xs text-muted">Au moins</span>
                <select name="salaryMin" defaultValue={params.salaryMin ?? ''} className={field}>
                  <option value="">Sans minimum</option>
                  {filters.salarySteps.map((step) => (
                    <option key={step} value={step}>
                      {formatEuros(step)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="text-xs text-muted">Au plus</span>
                <select name="salaryMax" defaultValue={params.salaryMax ?? ''} className={field}>
                  <option value="">Sans maximum</option>
                  {filters.salarySteps.map((step) => (
                    <option key={step} value={step}>
                      {formatEuros(step)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold">Métiers</legend>
            <p className="mt-0.5 text-xs text-muted">
              Touchez un nom pour déplier, cochez un domaine pour tous ses métiers. Nombre d’offres ouvertes à droite.
            </p>
            <div className="mt-2">
              <JobTreePicker tree={tree} selected={params.rome} />
            </div>
          </fieldset>
        </div>

        <footer className="grid grid-cols-2 gap-2 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Link
            href={clearHref}
            className="rounded-xl border border-border px-4 py-2.5 text-center text-sm font-semibold text-foreground hover:border-ghost"
          >
            Effacer
          </Link>
          <button
            type="submit"
            className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover"
          >
            Afficher les offres
          </button>
        </footer>
      </div>
    </form>
  );
}
