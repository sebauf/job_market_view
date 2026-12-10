'use client';

import { useEffect, useRef } from 'react';
import { facetCount, optionLabel, showOffersLabel, type FacetKind, type OfferFacets } from '@/lib/facet-counts';
import { formatCount } from '@/lib/format';
import { buildOfferQueryString, parseOfferListParams, type RawSearchParams } from '@/lib/search-params';

/**
 * Délai d'attente après la dernière modification avant de redemander les
 * comptes, en millisecondes. Cocher trois métiers d'affilée ne coûte qu'un
 * calcul ; 300 ms restent sous le seuil où l'attente se remarque.
 */
export const RECOUNT_DELAY_MS = 300;
/** Même délai, plus long pendant la frappe du texte : on attend la fin du mot. */
export const RECOUNT_TYPING_DELAY_MS = 600;

/**
 * Met à jour **en direct** les nombres du formulaire des offres pendant qu'on
 * coche ou choisit, avant d'envoyer la recherche.
 *
 * Amélioration progressive : le formulaire rendu par le serveur porte déjà
 * les comptes de la recherche en cours et fonctionne sans JavaScript. Ce
 * composant ne rend rien ; il écoute les changements du formulaire qui le
 * contient, redemande les comptes à `/api/offers/facets` et réécrit chaque
 * élément marqué `data-facet` (+ `data-value`) :
 *
 * - un `<option>` garde son libellé (`data-label`) et reçoit « · 1 234 » ;
 * - l'élément `data-format="button"` devient « Afficher 1 234 offres » ;
 * - tout autre élément reçoit le nombre seul.
 *
 * Une réponse arrivée après une plus récente est ignorée (requête annulée).
 * En cas d'échec, les anciens nombres restent : ils sont seulement en retard.
 */
export function LiveFacetCounts() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const form = marker.current?.closest('form');
    if (!form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight: AbortController | undefined;

    const recount = async () => {
      inFlight?.abort();
      const controller = new AbortController();
      inFlight = controller;
      form.setAttribute('aria-busy', 'true');
      try {
        const response = await fetch(`/api/offers/facets${facetQueryString(new FormData(form))}`, {
          signal: controller.signal,
          headers: { accept: 'application/json' },
        });
        if (!response.ok) return;
        applyFacets(form, (await response.json()) as OfferFacets);
      } catch {
        // Annulée par une demande plus récente, ou réseau coupé : on garde l'affichage.
      } finally {
        if (inFlight === controller) form.removeAttribute('aria-busy');
      }
    };

    const schedule = (event: Event) => {
      const typing = event.type === 'input' && (event.target as HTMLElement).matches('input[type="search"]');
      if (event.type === 'input' && !typing) return; // cases et listes : l'événement `change` suffit
      clearTimeout(timer);
      timer = setTimeout(recount, typing ? RECOUNT_TYPING_DELAY_MS : RECOUNT_DELAY_MS);
    };

    form.addEventListener('change', schedule);
    form.addEventListener('input', schedule);
    return () => {
      form.removeEventListener('change', schedule);
      form.removeEventListener('input', schedule);
      clearTimeout(timer);
      inFlight?.abort();
    };
  }, []);

  return <span ref={marker} hidden />;
}

/**
 * Paramètres de la recherche telle que le formulaire l'enverrait, lus comme
 * l'URL de `/offers` (bornes de salaire inversées remises dans l'ordre,
 * valeurs aberrantes ignorées). Fonction pure.
 */
export function facetQueryString(data: FormData): string {
  const raw: RawSearchParams = {};
  for (const key of new Set(data.keys())) {
    raw[key] = data.getAll(key).filter((value): value is string => typeof value === 'string');
  }
  const { page: _page, ...criteria } = parseOfferListParams(raw);
  return buildOfferQueryString(criteria);
}

/** Réécrit chaque élément `data-facet` de `root` avec les comptes reçus. */
export function applyFacets(root: ParentNode, facets: OfferFacets): void {
  for (const element of root.querySelectorAll<HTMLElement>('[data-facet]')) {
    const count = facetCount(facets, element.dataset.facet as FacetKind, element.dataset.value ?? '');
    if (element instanceof HTMLOptionElement) {
      element.textContent = optionLabel(element.dataset.label ?? '', count);
    } else if (element.dataset.format === 'button') {
      element.textContent = showOffersLabel(count);
    } else {
      element.textContent = formatCount(count);
    }
    element.toggleAttribute('data-empty', count === 0);
  }
}
