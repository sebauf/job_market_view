import { Filter } from 'mongodb';
import { sourceMatch } from 'src/shared/domain/offer-source';
import { RomeNodeCode } from 'src/shared/domain/rome-node-code';
import { OfferSearch, SalaryRange } from '../domain/offer-search';
import { OfferDocument } from './offer.document';

/** Salaire exploitable `{min, max, mid}` écrit par le pipeline (pipeline/src/refine/salary_value.py). */
export const COMPARABLE_SALARY = 'normalized.comparableSalary';

/**
 * Filtre MongoDB d'une recherche : offres ouvertes seulement, critères en ET.
 * `status: 'open'` écarte aussi les offres d'une autre source déjà publiées
 * ailleurs (`duplicate`, pipeline/src/refine/deduplicate.py).
 */
export function offerSearchFilter(search: OfferSearch): Filter<OfferDocument> {
  const filter: Filter<OfferDocument> = { status: 'open' };
  // $text exige l'index texte `offers_text` (cf. shared/infrastructure/mongo/indexes.ts).
  if (search.text !== null) filter.$text = { $search: search.text };
  if (search.romeCodes.length > 0) filter['payload.romeCode'] = { $in: search.romeCodes.map(romeCodeMatcher) };
  if (search.regionCode !== null) filter['normalized.location.regionCode'] = search.regionCode.value;
  if (search.contract !== null) filter['normalized.contract.category'] = search.contract;
  if (search.salary !== null) Object.assign(filter, salaryFilter(search.salary));
  if (search.source !== null) Object.assign(filter, sourceMatch(search.source));
  return filter;
}

/**
 * Un métier se compare à l'égalité ; un domaine ou un grand domaine, par
 * **préfixe** (`/^K23/`). Une expression ancrée au début, sans option,
 * profite de l'index sur `payload.romeCode` comme un intervalle de clés.
 */
function romeCodeMatcher(code: RomeNodeCode): string | RegExp {
  return code.level === 'metier' ? code.value : new RegExp(`^${code.value}`);
}

/**
 * Offres dont la fourchette brut annuel temps plein **chevauche** la
 * fourchette demandée : `offre.max ≥ min` et `offre.min ≤ max`. Une offre à
 * montant unique a `min = max`.
 *
 * Seules les offres au salaire exploitable sont candidates : le pipeline
 * n'écrit `comparableSalary` que pour elles (salaire lu, en euros, brut, sans
 * drapeau d'exclusion), et `null` pour les autres. Une comparaison à un
 * nombre (`$gte`, `$lte`) n'est jamais vraie pour `null` ou un champ absent :
 * pas besoin d'un `$type` en plus, que l'index ne saurait pas toujours servir.
 * Champ plat, sans tableau : l'index `offer_facets_source` peut couvrir la lecture.
 */
export function salaryFilter(range: SalaryRange): Filter<OfferDocument> {
  const filter: Filter<OfferDocument> = {};
  if (range.max !== null) filter[`${COMPARABLE_SALARY}.min`] = { $lte: range.max };
  if (range.min !== null) filter[`${COMPARABLE_SALARY}.max`] = { $gte: range.min };
  return filter;
}
