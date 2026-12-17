import Link from 'next/link';
import type { JobTree, MarketFilters } from '@/lib/api';
import { facetCount, optionLabel, showOffersLabel, type FacetKind, type OfferFacets } from '@/lib/facet-counts';
import { formatEuros } from '@/lib/format';
import { OFFER_SOURCES } from '@/lib/offer-sources';
import { advancedFilterCount, buildOfferQueryString, type OfferListParams } from '@/lib/search-params';
import { JobTreePicker } from './JobTreePicker';
import { LiveFacetCounts } from './LiveFacetCounts';
import { LinkPending } from './LinkPending';
import { Spinner } from './Spinner';
import { SubmitButton } from './SubmitButton';

const SHEET_ID = 'offer-filters-sheet';

/**
 * Paliers proposés, plus la borne en cours si elle n'en est pas un (salaire
 * déduit d'une question, URL partagée) : sans elle, la liste afficherait
 * « Sans minimum » et la recherche suivante perdrait la borne en silence.
 */
export function salaryChoices(steps: readonly number[], current: number | null): number[] {
  return current === null || steps.includes(current) ? [...steps] : [...steps, current].sort((a, b) => a - b);
}

/**
 * Filtres de la liste d'offres : un simple formulaire GET vers `/offers`. Pas
 * de JavaScript client — l'URL porte la recherche, se partage et revient avec
 * le bouton « précédent ». La page repart à 1 à chaque nouvelle recherche.
 *
 * Les filtres avancés (source, métiers, salaire) vivent dans un **panneau qui monte
 * du bas de l'écran**, ouvert par le bouton « Filtres ». C'est un élément
 * `popover` natif (Chrome 114+, Safari 17+) : ouverture, fermeture par
 * « Échap » ou en touchant le fond, couche au-dessus de la barre de
 * navigation, sans une ligne de JavaScript. Il reste **dans** le formulaire :
 * ses cases et listes partent avec la recherche.
 *
 * Chaque choix affiche le **nombre d'offres qu'il donnerait**, les autres
 * filtres restant tels quels (`facets`, calculés par le backend). Rendus ici
 * pour la recherche en cours, ils sont ensuite tenus à jour pendant qu'on
 * coche par `LiveFacetCounts`, seule part de JavaScript client — sans lui,
 * ils se recalculent à l'envoi. `facets` vaut `null` si le calcul a échoué :
 * les listes s'affichent alors sans nombres.
 */
export function OfferFilters({
  params,
  filters,
  tree,
  facets = null,
}: {
  params: OfferListParams;
  filters: MarketFilters;
  tree: JobTree;
  facets?: OfferFacets | null;
}) {
  // Option de liste avec son compte ; marquée pour la mise à jour en direct.
  const countedOption = (kind: FacetKind, value: string, label: string) => {
    const count = facets === null ? null : facetCount(facets, kind, value);
    return (
      <option key={value} value={value} data-facet={kind} data-value={value} data-label={label}>
        {optionLabel(label, count)}
      </option>
    );
  };
  const field = 'w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground transition-colors hover:border-ghost';
  const advanced = advancedFilterCount(params);
  // « Effacer » du panneau : on garde texte, région et contrat, on retire source, métiers et salaire.
  const clearHref = `/offers${buildOfferQueryString({ q: params.q, region: params.region, contract: params.contract })}`;

  return (
    <form method="get" action="/offers" role="search" className="offer-filters grid grid-cols-2 gap-2 sm:grid-cols-4">
      <LiveFacetCounts />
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
          {countedOption('region', '', 'Toute la France')}
          {filters.regions.map((region) => countedOption('region', region.code, region.name))}
        </select>
      </label>
      <label>
        <span className="sr-only">Type de contrat</span>
        <select name="contract" defaultValue={params.contract ?? ''} className={field}>
          {countedOption('contract', '', 'Tous contrats')}
          {filters.contracts.map((contract) => countedOption('contract', contract.category, contract.label))}
        </select>
      </label>
      <button
        type="button"
        popoverTarget={SHEET_ID}
        className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-ghost hover:bg-surface-hover sm:col-span-2"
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
      <SubmitButton
        pendingLabel="Recherche…"
        className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover sm:col-span-2"
      >
        Rechercher
      </SubmitButton>

      <div id={SHEET_ID} popover="auto" className="bottom-sheet" aria-labelledby={`${SHEET_ID}-title`}>
        <header className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 id={`${SHEET_ID}-title`} className="flex items-center gap-2 text-base font-bold">
            Filtres avancés
            {/* Visible seulement pendant le recalcul des nombres (formulaire `aria-busy`, cf. globals.css). */}
            <span className="facet-recount-indicator text-accent">
              <Spinner />
            </span>
          </h2>
          <button
            type="button"
            popoverTarget={SHEET_ID}
            popoverTargetAction="hide"
            className="rounded-lg px-2 py-1 text-sm text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            Fermer
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4">
          <fieldset>
            <legend className="text-sm font-semibold">Source</legend>
            <p className="mt-0.5 text-xs text-muted">
              Site qui publie l’offre. Une offre déjà publiée par France Travail n’est montrée qu’une fois.
            </p>
            <label className="mt-2 block">
              <span className="sr-only">Source des offres</span>
              <select name="source" defaultValue={params.source ?? ''} className={field}>
                {countedOption('source', '', 'Toutes les sources')}
                {OFFER_SOURCES.map((source) => countedOption('source', source.code, source.name))}
              </select>
            </label>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold">Salaire</legend>
            <p className="mt-0.5 text-xs text-muted">
              Brut annuel, équivalent temps plein. Les offres sans salaire indiqué sont alors masquées.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label>
                <span className="text-xs text-muted">Au moins</span>
                <select name="salaryMin" defaultValue={params.salaryMin ?? ''} className={field}>
                  {countedOption('salaryMin', '', 'Sans minimum')}
                  {salaryChoices(filters.salarySteps, params.salaryMin).map((step) =>
                    countedOption('salaryMin', String(step), formatEuros(step)),
                  )}
                </select>
              </label>
              <label>
                <span className="text-xs text-muted">Au plus</span>
                <select name="salaryMax" defaultValue={params.salaryMax ?? ''} className={field}>
                  {countedOption('salaryMax', '', 'Sans maximum')}
                  {salaryChoices(filters.salarySteps, params.salaryMax).map((step) =>
                    countedOption('salaryMax', String(step), formatEuros(step)),
                  )}
                </select>
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold">Métiers</legend>
            <p className="mt-0.5 text-xs text-muted">
              Touchez un nom pour déplier, cochez un domaine pour tous ses métiers. À droite, le nombre d’offres avec ce choix et les autres filtres.
            </p>
            <div className="mt-2">
              <JobTreePicker tree={tree} selected={params.rome} facets={facets} />
            </div>
          </fieldset>
        </div>

        <footer className="grid grid-cols-2 gap-2 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Link
            href={clearHref}
            className="flex items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-ghost hover:bg-surface-hover"
          >
            <LinkPending />
            Effacer
          </Link>
          {/* Le libellé est dans un <span> : LiveFacetCounts en réécrit le texte, la roue reste à côté. */}
          <SubmitButton className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover">
            <span data-facet="total" data-format="button">
              {showOffersLabel(facets?.total ?? null)}
            </span>
          </SubmitButton>
        </footer>
      </div>
    </form>
  );
}
