/**
 * Lecture des paramètres d'URL des écrans. Indulgente — c'est une URL tapée
 * ou partagée par un humain : une valeur aberrante est **ignorée**, pas
 * renvoyée au backend (qui, lui, est strict et répondrait 400).
 *
 * Seule la forme est vérifiée ici (comme `pattern` sur un champ de
 * formulaire) ; ce qu'une valeur veut dire reste au backend.
 */
export type RawSearchParams = Record<string, string | string[] | undefined>;

export interface OfferListParams {
  q: string | null;
  /** Codes ROME cochés, de tout niveau : grand domaine `K`, domaine `K23`, métier `K2304`. */
  rome: string[];
  region: string | null;
  contract: string | null;
  /** Fourchette de salaire, en euros brut annuel temps plein ; `null` = pas de borne. */
  salaryMin: number | null;
  salaryMax: number | null;
  /** Site qui publie l'offre (`adzuna`…) ; `null` = toutes les sources. */
  source: string | null;
  page: number;
}

const ROME = /^[A-Na-n]\d{4}$/;
// Nœud de l'arborescence ROME : grand domaine (K), domaine (K23) ou métier (K2304).
const ROME_NODE = /^[A-Na-n](\d{2}(\d{2})?)?$/;
/** Plafond du backend (`MAX_ROME_SELECTIONS`) : au-delà, il répondrait 400. */
export const MAX_ROME_SELECTIONS = 50;
/** Plafond du backend (`MAX_SALARY_BOUND`, euros brut annuel). */
const MAX_SALARY = 300_000;
const REGION = /^\d{2}$/;
// Département INSEE : deux chiffres, 2A/2B (Corse), 971 à 978 (outre-mer).
const DEPARTEMENT = /^(\d{2}|2[ABab]|97[1-8])$/;
const CONTRACT = /^[a-z_]{1,20}$/;
const SOURCE = /^[a-z_]{1,40}$/;
const MAX_TEXT = 100;

function first(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

function matching(value: string | null, pattern: RegExp): string | null {
  return value !== null && pattern.test(value) ? value : null;
}

export function parseRome(raw: string | string[] | undefined): string | null {
  return matching(first(raw), ROME)?.toUpperCase() ?? null;
}

export function parseDepartement(raw: string | string[] | undefined): string | null {
  return matching(first(raw), DEPARTEMENT)?.toUpperCase() ?? null;
}

export function parseRegion(raw: string | string[] | undefined): string | null {
  return matching(first(raw), REGION);
}

/**
 * Codes ROME cochés. Deux formes acceptées : paramètre répété (`rome=K&rome=M1805`,
 * ce qu'envoie le formulaire, une case par code) et liste à virgules
 * (`rome=K,M1805`, ce que produit `buildOfferQueryString`). Majuscules, sans
 * doublon, plafonnés comme au backend.
 */
export function parseRomeNodes(raw: string | string[] | undefined): string[] {
  const values = (Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]).flatMap((value) => value.split(','));
  const codes = values.map((value) => value.trim()).filter((value) => ROME_NODE.test(value));
  return [...new Set(codes.map((code) => code.toUpperCase()))].slice(0, MAX_ROME_SELECTIONS);
}

function parseSalary(raw: string | string[] | undefined): number | null {
  const text = first(raw);
  if (text === null || !/^\d{1,6}$/.test(text)) return null;
  const value = Number(text);
  return value <= MAX_SALARY ? value : null;
}

export function parseOfferListParams(params: RawSearchParams): OfferListParams {
  const page = Number(first(params.page));
  let salaryMin = parseSalary(params.salaryMin);
  let salaryMax = parseSalary(params.salaryMax);
  // Bornes inversées : on comprend l'intention plutôt que de tout ignorer.
  if (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) [salaryMin, salaryMax] = [salaryMax, salaryMin];
  return {
    q: first(params.q)?.slice(0, MAX_TEXT) ?? null,
    rome: parseRomeNodes(params.rome),
    region: parseRegion(params.region),
    contract: matching(first(params.contract), CONTRACT),
    salaryMin,
    salaryMax,
    source: matching(first(params.source), SOURCE),
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** Nombre de filtres du panneau avancé actifs : chaque code ROME, la fourchette de salaire, la source. */
export function advancedFilterCount(params: OfferListParams): number {
  return (
    params.rome.length +
    (params.salaryMin !== null || params.salaryMax !== null ? 1 : 0) +
    (params.source !== null ? 1 : 0)
  );
}

/**
 * `?q=…&rome=K23,M1805&page=2`, sans les filtres absents ni la page 1 ; chaîne
 * vide s'il ne reste rien. Sert à la fois aux liens de l'app et à l'appel du
 * backend, qui attend les codes ROME séparés par des virgules.
 */
export function buildOfferQueryString(params: Partial<OfferListParams>): string {
  const search = new URLSearchParams();
  for (const key of ['q', 'region', 'contract', 'source'] as const) {
    const value = params[key];
    if (value) search.set(key, value);
  }
  if (params.rome && params.rome.length > 0) search.set('rome', params.rome.join(','));
  for (const key of ['salaryMin', 'salaryMax'] as const) {
    const value = params[key];
    if (value !== null && value !== undefined) search.set(key, String(value));
  }
  if (params.page && params.page > 1) search.set('page', String(params.page));
  const text = search.toString();
  return text ? `?${text}` : '';
}

/** Plafond du backend pour une question en langage naturel (`MAX_QUESTION_LENGTH`). */
export const MAX_QUESTION_LENGTH = 300;
const ERROR_CODE = /^[A-Z_]{1,40}$/;

/**
 * Retour de la recherche en langage naturel (`/offers/ask`) : la question
 * posée, et le code d'erreur du backend si elle n'a pas pu être interprétée.
 * Hors de `OfferListParams` à dessein : un lien de page ou un nouveau filtre
 * ne les recopie pas, le bandeau ne suit que la réponse elle-même.
 */
export interface AskParams {
  question: string | null;
  error: string | null;
}

export function parseAskParams(params: RawSearchParams): AskParams {
  return {
    question: first(params.asked)?.slice(0, MAX_QUESTION_LENGTH) ?? null,
    error: matching(first(params.askError), ERROR_CODE),
  };
}
