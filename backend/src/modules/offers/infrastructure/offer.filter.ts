import { Filter } from 'mongodb';
import { EXCLUDED_SALARY_FLAGS } from 'src/modules/market/domain/salary-policy';
import { RomeNodeCode } from 'src/shared/domain/rome-node-code';
import { OfferSearch, SalaryRange } from '../domain/offer-search';
import { OfferDocument } from './offer.document';

const SALARY = 'normalized.salary';

/** Filtre MongoDB d'une recherche : offres ouvertes seulement, critères en ET. */
export function offerSearchFilter(search: OfferSearch): Filter<OfferDocument> {
  const filter: Filter<OfferDocument> = { status: 'open' };
  // $text exige l'index texte `offers_text` (cf. shared/infrastructure/mongo/indexes.ts).
  if (search.text !== null) filter.$text = { $search: search.text };
  if (search.romeCodes.length > 0) filter['payload.romeCode'] = { $in: search.romeCodes.map(romeCodeMatcher) };
  if (search.regionCode !== null) filter['normalized.location.regionCode'] = search.regionCode.value;
  if (search.contract !== null) filter['normalized.contract.category'] = search.contract;
  if (search.salary !== null) Object.assign(filter, salaryFilter(search.salary));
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
 * montant unique a `min = max` (pipeline/src/refine/salary.py).
 *
 * Seules les offres au salaire exploitable sont candidates, selon les mêmes
 * règles que les médianes (`SALARY_VALUE`, market.stages.ts) : salaire lu, en
 * euros, brut, sans drapeau d'exclusion de `salary-policy.ts`.
 */
function salaryFilter(range: SalaryRange): Filter<OfferDocument> {
  const annualMin: Record<string, unknown> = { $type: 'number' };
  if (range.max !== null) annualMin.$lte = range.max;
  const filter: Filter<OfferDocument> = {
    [`${SALARY}.status`]: 'parsed',
    [`${SALARY}.currency`]: 'EUR',
    [`${SALARY}.basis`]: 'gross',
    [`${SALARY}.flags`]: { $nin: [...EXCLUDED_SALARY_FLAGS] },
    [`${SALARY}.fullTimeAnnualMin`]: annualMin,
  };
  if (range.min !== null) filter[`${SALARY}.fullTimeAnnualMax`] = { $gte: range.min };
  return filter;
}
