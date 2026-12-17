import { ContractCategoryValue, parseContractCategory } from 'src/shared/domain/contract-category';
import { OfferSourceValue, parseOfferSource } from 'src/shared/domain/offer-source';
import { RegionCode } from 'src/shared/domain/region-code';
import { RomeNodeCode } from 'src/shared/domain/rome-node-code';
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
/**
 * Nombre maximal de nœuds ROME cochés à la fois (grands domaines, domaines ou
 * métiers). Borne la taille du filtre envoyé à MongoDB ; bien au-delà de ce
 * qu'on coche à la main sur un téléphone.
 */
export const MAX_ROME_SELECTIONS = 50;
/**
 * Plafond d'une borne de salaire, en euros brut annuel temps plein : le seuil
 * `implausibly_high` du pipeline (MAX_PLAUSIBLE_FULL_TIME_ANNUAL,
 * pipeline/src/refine/salary.py). Au-delà, toute offre est écartée de toute
 * façon : une borne plus haute ne peut être qu'une faute de frappe.
 */
export const MAX_SALARY_BOUND = 300_000;

/**
 * Fourchette de salaire demandée, en euros brut annuel équivalent temps plein.
 * Une borne absente vaut « pas de limite de ce côté ».
 */
export interface SalaryRange {
  min: number | null;
  max: number | null;
}

export interface OfferSearchInput {
  q?: unknown;
  /** Codes ROME de tout niveau, séparés par des virgules : `K23,M1805`. */
  rome?: unknown;
  region?: unknown;
  contract?: unknown;
  salaryMin?: unknown;
  salaryMax?: unknown;
  /** Source des offres (`france_travail`, `adzuna`, `choisir_le_service_public`) ; absente = toutes. */
  source?: unknown;
  page?: unknown;
  pageSize?: unknown;
}

/**
 * Objet-valeur : une recherche dans les offres **ouvertes**, validée une fois
 * pour toutes. Champs absents = `null` (liste vide pour les métiers).
 *
 * - `romeCodes` : une offre est retenue si son métier appartient à **l'un**
 *   des nœuds cochés (OU entre nœuds) ;
 * - `salary` : retenue si sa fourchette **chevauche** celle demandée ; dès
 *   qu'une borne est posée, les offres sans salaire exploitable sortent.
 * Les critères différents se combinent en ET.
 */
export class OfferSearch {
  private constructor(
    readonly text: string | null,
    readonly romeCodes: readonly RomeNodeCode[],
    readonly regionCode: RegionCode | null,
    readonly contract: ContractCategoryValue | null,
    readonly salary: SalaryRange | null,
    readonly source: OfferSourceValue | null,
    readonly page: number,
    readonly pageSize: number,
  ) {}

  static create(input: OfferSearchInput): OfferSearch {
    return new OfferSearch(
      parseText(input.q),
      parseRomeCodes(input.rome),
      isBlank(input.region) ? null : RegionCode.create(input.region),
      isBlank(input.contract) ? null : parseContractCategory(input.contract),
      parseSalaryRange(input.salaryMin, input.salaryMax),
      isBlank(input.source) ? null : parseOfferSource(input.source),
      parseInteger(input.page, 1, 1, MAX_PAGE, 'page'),
      parseInteger(input.pageSize, DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE, 'pageSize'),
    );
  }

  get skip(): number {
    return (this.page - 1) * this.pageSize;
  }

  /**
   * La même recherche **sans** le critère `facet` : base du compte de chaque
   * choix de ce critère (« combien d'offres si je choisis X, les autres
   * filtres restant tels quels »). Pour le salaire, seule la borne concernée
   * tombe : les paliers du minimum se comptent sous le maximum choisi.
   */
  without(facet: OfferFacet): OfferSearch {
    const salary = this.salary === null ? null : withoutSalaryBound(this.salary, facet);
    return new OfferSearch(
      this.text,
      facet === 'rome' ? [] : this.romeCodes,
      facet === 'region' ? null : this.regionCode,
      facet === 'contract' ? null : this.contract,
      salary,
      facet === 'source' ? null : this.source,
      1,
      this.pageSize,
    );
  }

  /** Clé stable des critères (page exclue) : deux recherches équivalentes ont la même. */
  get criteriaKey(): string {
    return JSON.stringify([
      this.text,
      this.romeCodes.map((code) => code.value).sort(),
      this.regionCode?.value ?? null,
      this.contract,
      this.salary?.min ?? null,
      this.salary?.max ?? null,
      this.source,
    ]);
  }
}

/** Critères qui ont des comptes par choix dans les filtres de l'app. */
export const OFFER_FACETS = ['rome', 'region', 'contract', 'source', 'salaryMin', 'salaryMax'] as const;
export type OfferFacet = (typeof OFFER_FACETS)[number];

function withoutSalaryBound(salary: SalaryRange, facet: OfferFacet): SalaryRange | null {
  const range = {
    min: facet === 'salaryMin' ? null : salary.min,
    max: facet === 'salaryMax' ? null : salary.max,
  };
  return range.min === null && range.max === null ? null : range;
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

function parseRomeCodes(raw: unknown): RomeNodeCode[] {
  if (isBlank(raw)) return [];
  if (typeof raw !== 'string') throw new InvalidOfferSearch('les codes ROME doivent être une chaîne');
  const codes = raw
    .split(',')
    .filter((part) => part.trim() !== '')
    .map((part) => RomeNodeCode.create(part));
  const unique = [...new Map(codes.map((code) => [code.value, code])).values()];
  if (unique.length > MAX_ROME_SELECTIONS) {
    throw new InvalidOfferSearch(`au plus ${MAX_ROME_SELECTIONS} métiers ou domaines à la fois`);
  }
  return unique;
}

function parseSalaryRange(rawMin: unknown, rawMax: unknown): SalaryRange | null {
  const min = isBlank(rawMin) ? null : parseInteger(rawMin, 0, 0, MAX_SALARY_BOUND, 'salaryMin');
  const max = isBlank(rawMax) ? null : parseInteger(rawMax, 0, 0, MAX_SALARY_BOUND, 'salaryMax');
  if (min === null && max === null) return null;
  if (min !== null && max !== null && min > max) {
    throw new InvalidOfferSearch('le salaire minimum dépasse le salaire maximum');
  }
  return { min, max };
}

function parseInteger(raw: unknown, fallback: number, min: number, max: number, name: string): number {
  if (isBlank(raw)) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new InvalidOfferSearch(`${name} doit être un entier entre ${min} et ${max}`);
  }
  return value;
}
