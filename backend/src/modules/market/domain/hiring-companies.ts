/**
 * Entreprises susceptibles de recruter d'un couple métier × département,
 * selon La Bonne Boite (collection `hiring_companies`, écrite par
 * pipeline/src/collect/hiring_companies.py), à côté de nos employeurs.
 *
 * Les deux nombres ne s'emboîtent pas : nos offres ne portent pas de SIRET,
 * on ne sait donc pas lesquelles des entreprises de La Bonne Boite publient.
 */
export interface HiringCompaniesCouple {
  departementCode: string;
  departementName: string | null;
  romeCode: string;
  /** Entreprises à fort potentiel d'embauche dans les 6 mois (La Bonne Boite). */
  companies: number;
  /** Employeurs distincts qui publient une offre ouverte chez nous, intermédiaires exclus. */
  publishers: number;
  /** Offres ouvertes chez nous à la dernière photographie. */
  openOffers: number;
  /** Jour du relevé La Bonne Boite (`2026-12-11`). */
  fetchedOn: string;
}

/**
 * Offres ouvertes sous lesquelles le pipeline n'interroge pas La Bonne Boite
 * (`MIN_OPEN_OFFERS` de pipeline/src/collect/hiring_companies.py, propriétaire
 * de la règle ; recopié ici pour l'expliquer à l'écran).
 */
export const HIRING_COMPANIES_MIN_OPEN_OFFERS = 30;
