import { Document } from 'mongodb';
import { FRANCE_TRAVAIL } from 'src/shared/domain/offer-source';
import { OfferSearch } from '../domain/offer-search';
import { COMPARABLE_SALARY, offerSearchFilter } from './offer.filter';

/**
 * Agrégations des comptes par choix de filtre (« facettes ») — fonctions
 * pures, testées comme données, sans base.
 *
 * Chaque critère est compté sur la recherche **privée de ce critère**
 * (`OfferSearch.without`) : cocher un métier de plus élargit la sélection
 * (OU entre métiers), il faut donc compter chaque métier sans tenir compte
 * des métiers déjà cochés, mais en tenant compte de la région, du contrat,
 * du salaire et du texte.
 *
 * Tous les champs lus (`payload.romeCode`, région, contrat, salaire
 * exploitable, source) sont dans l'index `offer_facets_source` : sans recherche texte, ces
 * agrégations se font dans l'index seul, sans ouvrir une offre.
 */

const GROUP_FIELDS = {
  rome: '$payload.romeCode',
  region: '$normalized.location.regionCode',
  contract: '$normalized.contract.category',
  // Offres d'avant les autres sources : sans `source`, elles viennent de France Travail.
  source: { $ifNull: ['$source', FRANCE_TRAVAIL] },
} as const;

export type ValueFacet = keyof typeof GROUP_FIELDS;
export type SalaryFacet = 'salaryMin' | 'salaryMax';

/** Effectif par valeur d'un champ ; `_id: null` regroupe les offres sans valeur. */
export function countByPipeline(search: OfferSearch, facet: ValueFacet): Document[] {
  return [
    { $match: offerSearchFilter(search.without(facet)) },
    { $group: { _id: GROUP_FIELDS[facet], count: { $sum: 1 } } },
  ];
}

/**
 * Effectif de chaque palier d'une borne de salaire, en un seul passage : un
 * compteur conditionnel par palier, plus le total sans cette borne (`all`).
 *
 * - `salaryMin = s` retient les offres dont le **maximum** atteint `s` ;
 * - `salaryMax = s` retient celles dont le **minimum** ne dépasse pas `s`.
 *
 * Mêmes règles que le filtre (`salaryFilter`). En expression d'agrégation,
 * `null` est **inférieur** à tout nombre : `$lte` serait vrai pour une offre
 * sans salaire, d'où le `$isNumber` du minimum.
 */
export function salaryStepsPipeline(search: OfferSearch, facet: SalaryFacet, steps: readonly number[]): Document[] {
  const min = `$${COMPARABLE_SALARY}.min`;
  const max = `$${COMPARABLE_SALARY}.max`;
  const counters: Document = {};
  for (const step of steps) {
    const matches =
      facet === 'salaryMin' ? { $gte: [max, step] } : { $and: [{ $isNumber: min }, { $lte: [min, step] }] };
    counters[stepKey(step)] = { $sum: { $cond: [matches, 1, 0] } };
  }
  return [
    { $match: offerSearchFilter(search.without(facet)) },
    { $group: { _id: null, all: { $sum: 1 }, ...counters } },
  ];
}

/** Nom du compteur d'un palier dans le résultat de `salaryStepsPipeline`. */
export function stepKey(step: number): string {
  return `s${step}`;
}

export interface ValueCounts {
  /** Offres retenues sans ce critère (choix « tous »). */
  all: number;
  values: { value: string; count: number }[];
}

export interface StepCounts {
  all: number;
  steps: { step: number; count: number }[];
}

/** Lignes `{_id, count}` d'un `countByPipeline` → total et valeurs non nulles, triées. */
export function toValueCounts(rows: Document[]): ValueCounts {
  let all = 0;
  const values: { value: string; count: number }[] = [];
  for (const row of rows) {
    const count = typeof row.count === 'number' ? row.count : 0;
    all += count;
    if (typeof row._id === 'string') values.push({ value: row._id, count });
  }
  values.sort((a, b) => a.value.localeCompare(b.value));
  return { all, values };
}

/** Ligne d'un `salaryStepsPipeline` (absente si aucune offre) → total et paliers. */
export function toStepCounts(row: Document | undefined, steps: readonly number[]): StepCounts {
  const numberAt = (key: string) => (typeof row?.[key] === 'number' ? (row[key] as number) : 0);
  return { all: numberAt('all'), steps: steps.map((step) => ({ step, count: numberAt(stepKey(step)) })) };
}
