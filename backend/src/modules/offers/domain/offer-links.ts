/**
 * Page publique d'une offre sur le site candidat de France Travail. C'est le
 * lien « voir l'offre » de l'application, et la mention de la source exigée
 * par les conditions de réutilisation de l'API.
 */
export const FRANCE_TRAVAIL_OFFER_URL = 'https://candidat.francetravail.fr/offres/recherche/detail/';

export function franceTravailOfferUrl(offerId: string): string {
  return `${FRANCE_TRAVAIL_OFFER_URL}${encodeURIComponent(offerId)}`;
}
