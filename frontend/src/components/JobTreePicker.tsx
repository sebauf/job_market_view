import type { JobTree } from '@/lib/api';
import { facetCount, type OfferFacets } from '@/lib/facet-counts';
import { formatCount } from '@/lib/format';
import { containsSelection } from '@/lib/job-tree';

/**
 * Choix des métiers dans l'arborescence ROME, à trois niveaux dépliables —
 * grand domaine > domaine professionnel > métier — en HTML pur :
 *
 * - chaque niveau est un `<details>` natif : on le déplie en touchant son nom
 *   (aucun JavaScript, accessible au clavier et aux lecteurs d'écran) ;
 * - chaque nœud a sa case `name="rome"` : cocher un domaine envoie **un** code
 *   (`K23`) que le backend lit comme « tous ses métiers ». Le formulaire GET
 *   répète `rome=` pour chaque case cochée ;
 * - la case est **hors** de la zone qui déplie (cible tactile séparée de
 *   44 px) : un contrôle interactif dans un `<summary>` capte le toucher sans
 *   ouvrir ni fermer le niveau ;
 * - quand un niveau est coché, ses descendants sont grisés et marqués
 *   « inclus » en CSS (`:has`, cf. `.rome-tree` dans globals.css), y compris
 *   avant l'envoi du formulaire ;
 * - les niveaux qui contiennent la sélection en cours sont ouverts d'emblée ;
 * - à droite, le nombre d'offres que donnerait ce choix avec les autres
 *   filtres en cours (`facets`), à défaut les offres ouvertes de toute la
 *   France. Chaque nombre est marqué `data-facet="rome"` pour que
 *   `LiveFacetCounts` le mette à jour pendant qu'on coche.
 */
export function JobTreePicker({
  tree,
  selected,
  facets = null,
}: {
  tree: JobTree;
  selected: readonly string[];
  facets?: OfferFacets | null;
}) {
  const countOf = (node: { code: string; openOffers: number }) =>
    facets === null ? node.openOffers : facetCount(facets, 'rome', node.code);
  if (tree.grandDomains.length === 0) {
    return <p className="px-1 py-4 text-sm text-muted">Aucun métier disponible pour l’instant.</p>;
  }
  return (
    <ul className="rome-tree divide-y divide-border-subtle">
      {tree.grandDomains.map((grand) => (
        <li key={grand.code}>
          <details open={containsSelection(grand.code, selected)}>
            <NodeSummary code={grand.code} label={grand.label} count={countOf(grand)} selected={selected} strong />
            <ul className="rome-children pl-6">
              {grand.domains.map((domain) => (
                <li key={domain.code}>
                  <details open={containsSelection(domain.code, selected)}>
                    <NodeSummary code={domain.code} label={domain.label} count={countOf(domain)} selected={selected} />
                    <ul className="rome-children pl-6">
                      {domain.jobs.map((job) => (
                        <li key={job.code}>
                          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg py-1.5 pr-2 text-sm transition-colors hover:bg-surface-hover">
                            <input
                              type="checkbox"
                              name="rome"
                              value={job.code}
                              defaultChecked={selected.includes(job.code)}
                              className="size-5 shrink-0 accent-accent"
                            />
                            <span className="flex-1">{job.label}</span>
                            <OfferCount code={job.code} value={countOf(job)} />
                          </label>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}

function NodeSummary({
  code,
  label,
  count,
  selected,
  strong = false,
}: {
  code: string;
  label: string;
  count: number;
  selected: readonly string[];
  strong?: boolean;
}) {
  return (
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-lg pr-2 transition-colors hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
      <label className="flex size-11 shrink-0 items-center justify-center">
        <input
          type="checkbox"
          name="rome"
          value={code}
          defaultChecked={selected.includes(code)}
          aria-label={`Tout « ${label} »`}
          className="size-5 accent-accent"
        />
      </label>
      <span className={`flex-1 py-2 text-sm ${strong ? 'font-semibold' : ''}`}>
        {label}
        <span className="rome-included ml-2 hidden rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
          tout inclus
        </span>
      </span>
      <OfferCount code={code} value={count} />
      <svg aria-hidden="true" viewBox="0 0 20 20" className="rome-chevron size-4 shrink-0 text-faint transition-transform">
        <path d="M7 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </summary>
  );
}

function OfferCount({ code, value }: { code: string; value: number }) {
  return (
    <span
      className="rome-count shrink-0 tabular-nums text-xs text-faint"
      title="offres avec ce choix"
      data-facet="rome"
      data-value={code}
      data-empty={value === 0 ? '' : undefined}
    >
      {formatCount(value)}
    </span>
  );
}
