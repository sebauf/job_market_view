import type { JobTree } from '@/lib/api';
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
 * - les niveaux qui contiennent la sélection en cours sont ouverts d'emblée.
 */
export function JobTreePicker({ tree, selected }: { tree: JobTree; selected: readonly string[] }) {
  if (tree.grandDomains.length === 0) {
    return <p className="px-1 py-4 text-sm text-muted">Aucun métier disponible pour l’instant.</p>;
  }
  return (
    <ul className="rome-tree divide-y divide-border-subtle">
      {tree.grandDomains.map((grand) => (
        <li key={grand.code}>
          <details open={containsSelection(grand.code, selected)}>
            <NodeSummary code={grand.code} label={grand.label} openOffers={grand.openOffers} selected={selected} strong />
            <ul className="rome-children pl-6">
              {grand.domains.map((domain) => (
                <li key={domain.code}>
                  <details open={containsSelection(domain.code, selected)}>
                    <NodeSummary code={domain.code} label={domain.label} openOffers={domain.openOffers} selected={selected} />
                    <ul className="rome-children pl-6">
                      {domain.jobs.map((job) => (
                        <li key={job.code}>
                          <label className="flex min-h-11 items-center gap-3 py-1.5 pr-2 text-sm">
                            <input
                              type="checkbox"
                              name="rome"
                              value={job.code}
                              defaultChecked={selected.includes(job.code)}
                              className="size-5 shrink-0 accent-accent"
                            />
                            <span className="flex-1">{job.label}</span>
                            <OfferCount value={job.openOffers} />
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
  openOffers,
  selected,
  strong = false,
}: {
  code: string;
  label: string;
  openOffers: number;
  selected: readonly string[];
  strong?: boolean;
}) {
  return (
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 pr-2 [&::-webkit-details-marker]:hidden">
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
      <OfferCount value={openOffers} />
      <svg aria-hidden="true" viewBox="0 0 20 20" className="rome-chevron size-4 shrink-0 text-faint transition-transform">
        <path d="M7 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </summary>
  );
}

function OfferCount({ value }: { value: number }) {
  return (
    <span className="shrink-0 tabular-nums text-xs text-faint" title="offres ouvertes">
      {formatCount(value)}
    </span>
  );
}
