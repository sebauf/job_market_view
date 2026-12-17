/**
 * Sites dont l'app montre les offres, copie de `OFFER_SOURCES`
 * (backend/src/shared/domain/offer-source.ts, qui suit pipeline/src/sources.py).
 * Ici pour le filtre par source et la mention des sources sur la liste, qui
 * ne dépendent d'aucune offre en particulier.
 */
export const FRANCE_TRAVAIL = 'france_travail';

export const OFFER_SOURCES = [
  { code: FRANCE_TRAVAIL, name: 'France Travail', siteUrl: 'https://francetravail.io/data/api/offres-emploi' },
  { code: 'adzuna', name: 'Adzuna', siteUrl: 'https://www.adzuna.fr' },
  {
    code: 'choisir_le_service_public',
    name: 'Choisir le service public',
    siteUrl: 'https://www.data.gouv.fr/datasets/les-offres-diffusees-sur-choisir-le-service-public',
  },
] as const;

export type OfferSourceCode = (typeof OFFER_SOURCES)[number]['code'];

export function offerSourceName(code: string): string {
  return OFFER_SOURCES.find((source) => source.code === code)?.name ?? code;
}
