import type { components } from './api-types';
import { formatCount } from './format';

/**
 * Lecture des comptes par choix de filtre (« facettes ») renvoyés par
 * `GET /offers/facets`. Fonctions pures, sans `server-only` : elles servent au
 * rendu serveur du formulaire **et** au script qui met les nombres à jour
 * pendant qu'on coche (`LiveFacetCounts`).
 *
 * Chaque compte répond à « combien d'offres si je choisis ceci, les autres
 * filtres restant tels quels » — le backend compte chaque critère sans
 * lui-même.
 */
export type OfferFacets = components['schemas']['OfferFacetsResponse'];

/** Critère d'un élément qui affiche un compte (`data-facet`). */
export type FacetKind = 'total' | 'rome' | 'region' | 'contract' | 'source' | 'salaryMin' | 'salaryMax';

/**
 * Offres que donnerait la valeur `value` du critère `kind`. Valeur vide = le
 * choix « tous » (« Toute la France », « Sans minimum »…). Pour les métiers,
 * `value` est un nœud de tout niveau : un domaine (`K23`) additionne ses
 * métiers, puisque son code est leur préfixe.
 */
export function facetCount(facets: OfferFacets, kind: FacetKind, value: string): number {
  switch (kind) {
    case 'total':
      return facets.total;
    case 'rome':
      return value === ''
        ? facets.rome.all
        : facets.rome.values.reduce((sum, row) => (row.value.startsWith(value) ? sum + row.count : sum), 0);
    case 'region':
    case 'contract':
    case 'source':
      return value === '' ? facets[kind].all : (facets[kind].values.find((row) => row.value === value)?.count ?? 0);
    case 'salaryMin':
    case 'salaryMax':
      return value === ''
        ? facets[kind].all
        : (facets[kind].steps.find((row) => String(row.step) === value)?.count ?? 0);
  }
}

/** Texte d'une option de liste déroulante avec son compte : « Bretagne · 1 234 ». */
export function optionLabel(label: string, count: number | null): string {
  return count === null ? label : `${label} · ${formatCount(count)}`;
}

/** Libellé du bouton du panneau : « Afficher 1 234 offres ». */
export function showOffersLabel(total: number | null): string {
  if (total === null) return 'Afficher les offres';
  return `Afficher ${formatCount(total)} offre${total > 1 ? 's' : ''}`;
}
