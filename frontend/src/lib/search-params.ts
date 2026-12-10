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
  rome: string | null;
  region: string | null;
  contract: string | null;
  page: number;
}

const ROME = /^[A-Na-n]\d{4}$/;
const REGION = /^\d{2}$/;
// Département INSEE : deux chiffres, 2A/2B (Corse), 971 à 978 (outre-mer).
const DEPARTEMENT = /^(\d{2}|2[ABab]|97[1-8])$/;
const CONTRACT = /^[a-z_]{1,20}$/;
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

export function parseOfferListParams(params: RawSearchParams): OfferListParams {
  const page = Number(first(params.page));
  return {
    q: first(params.q)?.slice(0, MAX_TEXT) ?? null,
    rome: parseRome(params.rome),
    region: parseRegion(params.region),
    contract: matching(first(params.contract), CONTRACT),
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** `?q=…&page=2`, sans les filtres absents ni la page 1 ; chaîne vide s'il ne reste rien. */
export function buildOfferQueryString(params: Partial<OfferListParams>): string {
  const search = new URLSearchParams();
  for (const key of ['q', 'rome', 'region', 'contract'] as const) {
    const value = params[key];
    if (value) search.set(key, value);
  }
  if (params.page && params.page > 1) search.set('page', String(params.page));
  const text = search.toString();
  return text ? `?${text}` : '';
}
