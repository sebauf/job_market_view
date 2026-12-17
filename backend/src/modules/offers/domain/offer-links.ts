/**
 * Page publique d'une offre sur le site candidat de France Travail. C'est le
 * lien « voir l'offre » de l'application, et la mention de la source exigée
 * par les conditions de réutilisation de l'API.
 */
export const FRANCE_TRAVAIL_OFFER_URL = 'https://candidat.francetravail.fr/offres/recherche/detail/';

export function franceTravailOfferUrl(offerId: string): string {
  return `${FRANCE_TRAVAIL_OFFER_URL}${encodeURIComponent(offerId)}`;
}

/**
 * Choisir le service public ne publie pas l'adresse de ses offres dans son
 * fichier ouvert : le lien est celui de sa recherche par mot-clé, sur la
 * référence de l'offre (vérifié en décembre 2026).
 */
export const PUBLIC_SERVICE_SEARCH_URL = 'https://choisirleservicepublic.gouv.fr/nos-offres/filtres/mot-cles/';

export function publicServiceOfferUrl(reference: string): string {
  return `${PUBLIC_SERVICE_SEARCH_URL}${encodeURIComponent(reference)}/`;
}
