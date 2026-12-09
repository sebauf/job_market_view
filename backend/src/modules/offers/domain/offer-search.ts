import { ContractCategoryValue, parseContractCategory } from 'src/shared/domain/contract-category';
import { RegionCode } from 'src/shared/domain/region-code';
import { RomeCode } from 'src/shared/domain/rome-code';
import { InvalidOfferSearch } from './offers.errors';

/** Taille de page par défaut : une liste lisible sur un écran de téléphone sans trop défiler. */
export const DEFAULT_PAGE_SIZE = 20;
/** Plafond d'une page : borne le coût d'une requête, quel que soit le client. */
export const MAX_PAGE_SIZE = 50;
/**
 * Dernière page accessible. Au-delà, `skip` oblige MongoDB à parcourir puis
 * jeter des dizaines de milliers de documents : on demande d'affiner plutôt.
 */
export const MAX_PAGE = 200;
/** Longueur maximale du texte recherché, en caractères. */
export const MAX_QUERY_LENGTH = 100;

export interface OfferSearchInput {
  q?: unknown;
  rome?: unknown;
  region?: unknown;
  contract?: unknown;
  page?: unknown;
  pageSize?: unknown;
}

/**
 * Objet-valeur : une recherche dans les offres **ouvertes**, validée une fois
 * pour toutes. Champs absents = `null`.
 */
export class OfferSearch {
  private constructor(
    readonly text: string | null,
    readonly romeCode: RomeCode | null,
    readonly regionCode: RegionCode | null,
    readonly contract: ContractCategoryValue | null,
    readonly page: number,
    readonly pageSize: number,
  ) {}

  static create(input: OfferSearchInput): OfferSearch {
    return new OfferSearch(
      parseText(input.q),
      isBlank(input.rome) ? null : RomeCode.create(input.rome),
      isBlank(input.region) ? null : RegionCode.create(input.region),
      isBlank(input.contract) ? null : parseContractCategory(input.contract),
      parseInteger(input.page, 1, 1, MAX_PAGE, 'page'),
      parseInteger(input.pageSize, DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE, 'pageSize'),
    );
  }

  get skip(): number {
    return (this.page - 1) * this.pageSize;
  }
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

function parseText(raw: unknown): string | null {
  if (isBlank(raw)) return null;
  if (typeof raw !== 'string') throw new InvalidOfferSearch('le texte recherché doit être une chaîne');
  const text = raw.trim().replace(/\s+/g, ' ');
  if (text.length > MAX_QUERY_LENGTH) {
    throw new InvalidOfferSearch(`le texte recherché dépasse ${MAX_QUERY_LENGTH} caractères`);
  }
  return text;
}

function parseInteger(raw: unknown, fallback: number, min: number, max: number, name: string): number {
  if (isBlank(raw)) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new InvalidOfferSearch(`${name} doit être un entier entre ${min} et ${max}`);
  }
  return value;
}
