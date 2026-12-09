import { InvalidInputError } from './domain-error';

/**
 * Catégories de contrat écrites par le pipeline dans
 * `normalized.contract.category` (cf. pipeline/src/refine/contract.py, seul
 * propriétaire du classement des codes de l'API). Le libellé français est
 * donné ici pour que le frontend n'ait rien à traduire.
 */
export const CONTRACT_CATEGORY_LABELS = {
  cdi: 'CDI',
  cdd: 'CDD',
  interim: 'Intérim',
  seasonal: 'Saisonnier',
  self_employed: 'Indépendant, franchise',
  other: 'Autre contrat',
  unknown: 'Non précisé',
} as const;

export type ContractCategoryValue = keyof typeof CONTRACT_CATEGORY_LABELS;

export const CONTRACT_CATEGORIES = Object.keys(CONTRACT_CATEGORY_LABELS) as ContractCategoryValue[];

export function isContractCategory(value: unknown): value is ContractCategoryValue {
  return typeof value === 'string' && Object.hasOwn(CONTRACT_CATEGORY_LABELS, value);
}

/** Libellé d'une catégorie lue en base ; une valeur inconnue (pipeline plus récent) est rendue telle quelle. */
export function contractCategoryLabel(value: string): string {
  return isContractCategory(value) ? CONTRACT_CATEGORY_LABELS[value] : value;
}

export function parseContractCategory(raw: unknown): ContractCategoryValue {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : raw;
  if (!isContractCategory(value)) throw new InvalidContractCategory(raw);
  return value;
}

export class InvalidContractCategory extends InvalidInputError {
  readonly code = 'INVALID_CONTRACT_CATEGORY';

  constructor(raw: unknown) {
    super(`Type de contrat inconnu (« ${String(raw)} ») : attendu ${CONTRACT_CATEGORIES.join(', ')}.`);
  }
}
