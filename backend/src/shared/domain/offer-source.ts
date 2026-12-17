import { InvalidInputError } from './domain-error';

/**
 * Sources des offres, écrites par le pipeline dans le champ `source` de
 * `offers` (cf. pipeline/src/sources.py, seul propriétaire de la liste).
 * Une offre sans `source` a été collectée avant l'ajout des autres sources :
 * elle vient de France Travail.
 *
 * `siteUrl` : la page citée en mention de la source sur chaque écran qui
 * montre ses offres. Adzuna exige un lien vers son site à côté de chaque
 * annonce (conditions d'utilisation de son API, décembre 2026).
 */
export const OFFER_SOURCES = {
  france_travail: { name: 'France Travail', siteUrl: 'https://francetravail.io/data/api/offres-emploi' },
  adzuna: { name: 'Adzuna', siteUrl: 'https://www.adzuna.fr' },
  choisir_le_service_public: {
    name: 'Choisir le service public',
    siteUrl: 'https://www.data.gouv.fr/datasets/les-offres-diffusees-sur-choisir-le-service-public',
  },
} as const;

export type OfferSourceValue = keyof typeof OFFER_SOURCES;

export const OFFER_SOURCE_CODES = Object.keys(OFFER_SOURCES) as OfferSourceValue[];

export const FRANCE_TRAVAIL: OfferSourceValue = 'france_travail';

export function isOfferSource(value: unknown): value is OfferSourceValue {
  return typeof value === 'string' && Object.hasOwn(OFFER_SOURCES, value);
}

/** Source d'un document lu en base : absente = France Travail ; inconnue (pipeline plus récent) = rendue telle quelle. */
export function offerSourceOf(raw: unknown): string {
  return typeof raw === 'string' && raw.trim() !== '' ? raw : FRANCE_TRAVAIL;
}

export function offerSourceName(value: string): string {
  return isOfferSource(value) ? OFFER_SOURCES[value].name : value;
}

export function parseOfferSource(raw: unknown): OfferSourceValue {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : raw;
  if (!isOfferSource(value)) throw new InvalidOfferSource(raw);
  return value;
}

/**
 * Filtre MongoDB des offres d'une source. France Travail retient aussi les
 * offres sans champ `source` (l'égalité à `null` couvre un champ absent).
 */
export function sourceMatch(source: OfferSourceValue): { source: string | { $in: (string | null)[] } } {
  return { source: source === FRANCE_TRAVAIL ? { $in: [FRANCE_TRAVAIL, null] } : source };
}

export class InvalidOfferSource extends InvalidInputError {
  readonly code = 'INVALID_OFFER_SOURCE';

  constructor(raw: unknown) {
    super(`Source inconnue (« ${String(raw)} ») : attendu ${OFFER_SOURCE_CODES.join(', ')}.`);
  }
}
