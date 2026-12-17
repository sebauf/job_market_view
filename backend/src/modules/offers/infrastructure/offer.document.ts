/**
 * Forme d'un document de la collection `offers`, écrite par le pipeline
 * (pipeline/src/collect/store.py et pipeline/src/refine/normalize.py).
 *
 * `payload` est la dernière version renvoyée par l'API France Travail, sans
 * le champ `contact` ; tout y est facultatif, l'API omet les champs vides.
 * Les offres des autres sources y sont traduites au même format par le
 * pipeline (pipeline/src/collect/partner_store.py).
 * `normalized` manque tant que la normalisation n'est pas passée sur l'offre.
 */
export interface OfferDocument {
  _id: string;
  /**
   * `open`, `closed`, ou `duplicate` : offre d'une autre source que France
   * Travail déjà publiée par une offre ouverte (pipeline/src/refine/deduplicate.py).
   */
  status: 'open' | 'closed' | 'duplicate';
  /** `france_travail`, `adzuna`, `choisir_le_service_public` ; absent = France Travail (offres plus anciennes). */
  source?: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  closedAt?: Date | null;
  payload: OfferPayload;
  normalized?: NormalizedOffer;
}

export interface OfferPayload {
  intitule?: string;
  description?: string;
  dateCreation?: string;
  dateActualisation?: string;
  romeCode?: string;
  romeLibelle?: string;
  appellationlibelle?: string;
  /** Choisir le service public : référence de l'offre chez l'employeur. */
  reference?: string;
  typeContratLibelle?: string;
  experienceLibelle?: string;
  qualificationLibelle?: string;
  secteurActiviteLibelle?: string;
  dureeTravailLibelle?: string;
  alternance?: boolean;
  entreprise?: { nom?: string };
  lieuTravail?: { libelle?: string };
  salaire?: { libelle?: string; commentaire?: string };
  origineOffre?: { origine?: string; urlOrigine?: string; partenaires?: { nom?: string }[] };
}

export interface NormalizedOffer {
  location?: { regionCode?: string | null; regionName?: string | null };
  contract?: { category?: string; workStudy?: boolean };
  salary?: {
    status?: string;
    fullTimeAnnualMin?: number | null;
    fullTimeAnnualMax?: number | null;
    flags?: string[];
  };
  /**
   * Salaire **exploitable** (brut annuel temps plein, hors drapeaux
   * d'exclusion), `null` si l'offre est écartée ; absent avant la version 2 de
   * la normalisation. Règle : pipeline/src/refine/salary_value.py.
   */
  comparableSalary?: { min: number; max: number; mid: number } | null;
  /**
   * Entreprise normalisée (version 3) ; absente avant. `via` : premier
   * partenaire qui a transmis l'offre. Règle : pipeline/src/refine/company.py.
   */
  company?: {
    name?: string | null;
    key?: string | null;
    status?: 'named' | 'anonymous' | 'partner_unnamed';
    via?: string | null;
    intermediary?: boolean;
  };
}
