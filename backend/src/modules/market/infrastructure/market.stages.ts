import { Document } from 'mongodb';
import { MarketScope } from '../domain/market-scope';
import { EXCLUDED_SALARY_FLAGS } from '../domain/salary-policy';

/**
 * Briques des agrégations MongoDB du marché — fonctions pures, testées sans
 * base. Les chemins sont ceux écrits par le pipeline (cf.
 * modules/offers/infrastructure/offer.document.ts).
 */

const SALARY = '$normalized.salary';

/** Filtre de périmètre, à combiner avec un filtre de statut ou de date. */
export function scopeMatch(scope: MarketScope): Document {
  const match: Document = {};
  if (scope.romeCode !== null) match['payload.romeCode'] = scope.romeCode.value;
  if (scope.regionCode !== null) match['normalized.location.regionCode'] = scope.regionCode.value;
  return match;
}

/**
 * Le salaire d'une offre pour les médianes : brut annuel équivalent temps
 * plein, milieu de la fourchette, ou `null` si l'offre doit être écartée
 * (salaire non lu, hors euros, net, ou porteur d'un drapeau d'exclusion de
 * `salary-policy.ts`). `$avg` sur un tableau ignore un maximum absent.
 */
export const SALARY_VALUE: Document = {
  $cond: [
    {
      $and: [
        { $eq: [`${SALARY}.status`, 'parsed'] },
        { $eq: [`${SALARY}.currency`, 'EUR'] },
        { $eq: [`${SALARY}.basis`, 'gross'] },
        { $isNumber: `${SALARY}.fullTimeAnnualMin` },
        {
          $eq: [
            { $size: { $setIntersection: [{ $ifNull: [`${SALARY}.flags`, []] }, [...EXCLUDED_SALARY_FLAGS]] } },
            0,
          ],
        },
      ],
    },
    { $avg: [`${SALARY}.fullTimeAnnualMin`, `${SALARY}.fullTimeAnnualMax`] },
    null,
  ],
};

/**
 * Accumulateurs de `$group` : médiane et effectif des salaires exploitables.
 * `$median` (MongoDB ≥ 7.0) ignore les valeurs non numériques, donc les
 * offres écartées ; `approximate` est la seule méthode disponible, exacte à
 * l'unité près sur ces volumes. Suppose un champ `salaryValue` (cf. `withSalaryValue`).
 */
export const SALARY_ACCUMULATORS: Document = {
  salaryMedian: { $median: { input: '$salaryValue', method: 'approximate' } },
  salarySampleSize: { $sum: { $cond: [{ $isNumber: '$salaryValue' }, 1, 0] } },
};

export const withSalaryValue: Document = { $addFields: { salaryValue: SALARY_VALUE } };

/** Lit les accumulateurs ci-dessus dans un résultat de `$group`. */
export function salarySampleOf(row: Document): { median: number | null; sampleSize: number } {
  return {
    median: typeof row.salaryMedian === 'number' ? row.salaryMedian : null,
    sampleSize: typeof row.salarySampleSize === 'number' ? row.salarySampleSize : 0,
  };
}

/** Offres ouvertes du périmètre : effectif, salaire, répartition des contrats. */
export function openStockPipeline(scope: MarketScope): Document[] {
  return [
    { $match: { status: 'open', ...scopeMatch(scope) } },
    withSalaryValue,
    {
      $facet: {
        totals: [{ $group: { _id: null, openOffers: { $sum: 1 }, ...SALARY_ACCUMULATORS } }],
        contracts: [
          { $group: { _id: { $ifNull: ['$normalized.contract.category', 'unknown'] }, count: { $sum: 1 } } },
        ],
      },
    },
  ];
}

/**
 * Métiers par offres ouvertes. `payload.dateCreation` est une chaîne ISO 8601
 * en UTC : la comparer à une autre chaîne ISO revient à comparer les dates.
 */
export function topJobsPipeline(scope: MarketScope, since: Date, limit: number): Document[] {
  return [
    { $match: { status: 'open', 'payload.romeCode': { $type: 'string' }, ...scopeMatch(scope) } },
    withSalaryValue,
    {
      $group: {
        _id: '$payload.romeCode',
        romeLabel: { $max: '$payload.romeLibelle' },
        openOffers: { $sum: 1 },
        newOffers: { $sum: { $cond: [{ $gte: ['$payload.dateCreation', since.toISOString()] }, 1, 0] } },
        ...SALARY_ACCUMULATORS,
      },
    },
    { $sort: { openOffers: -1, _id: 1 } },
    { $limit: limit },
  ];
}

/** Offres créées depuis le mois `fromMonth`, ouvertes ou fermées, par mois de création. */
export function monthlySalariesPipeline(scope: MarketScope, fromMonth: string): Document[] {
  return [
    { $match: { 'payload.dateCreation': { $gte: `${fromMonth}-01` }, ...scopeMatch(scope) } },
    withSalaryValue,
    {
      $group: {
        _id: { $substrBytes: ['$payload.dateCreation', 0, 7] },
        offers: { $sum: 1 },
        ...SALARY_ACCUMULATORS,
      },
    },
    { $sort: { _id: 1 } },
  ];
}

/** Offres ouvertes par région ; `_id: null` regroupe les offres sans région. */
export function regionsPipeline(scope: MarketScope): Document[] {
  return [
    { $match: { status: 'open', ...scopeMatch(scope) } },
    withSalaryValue,
    {
      $group: {
        _id: { $ifNull: ['$normalized.location.regionCode', null] },
        regionName: { $max: '$normalized.location.regionName' },
        openOffers: { $sum: 1 },
        ...SALARY_ACCUMULATORS,
      },
    },
  ];
}

/**
 * Offres ouvertes par code ROME, toute la France (arbre du filtre par métier).
 * Les offres sans code ROME sont écartées : elles n'ont pas de place dans
 * l'arbre.
 */
export function openOffersByRomePipeline(): Document[] {
  return [
    { $match: { status: 'open', 'payload.romeCode': { $type: 'string' } } },
    { $group: { _id: '$payload.romeCode', romeLabel: { $max: '$payload.romeLibelle' }, openOffers: { $sum: 1 } } },
  ];
}
