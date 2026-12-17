import { OfferId } from '../../domain/offer-id';
import { OfferSearch } from '../../domain/offer-search';

export interface OfferContractView {
  /** Catégorie normalisée par le pipeline (`cdi`, `cdd`, `interim`…). */
  category: string;
  /** Libellé français de la catégorie. */
  label: string;
  /** Libellé détaillé de France Travail (« CDD - 6 Mois »), `null` s'il manque. */
  detail: string | null;
}

export interface OfferSalaryView {
  /** Libellé publié par le recruteur, tel quel. */
  label: string | null;
  /** Brut annuel équivalent temps plein (35 h), calculé par le pipeline. */
  fullTimeAnnualMin: number | null;
  fullTimeAnnualMax: number | null;
}

/** Site qui publie l'offre, pour l'afficher et le citer. */
export interface OfferSourceView {
  /** `france_travail`, `adzuna`, `choisir_le_service_public`. */
  code: string;
  name: string;
  /** Page à citer en mention de la source (exigée par France Travail et Adzuna). */
  siteUrl: string | null;
}

export interface OfferSummaryView {
  id: string;
  source: OfferSourceView;
  title: string;
  /** Nom publié par le recruteur ; `null` quand l'offre ne le donne pas. */
  company: string | null;
  /** Sans nom d'entreprise : partenaire qui a transmis l'offre (« DIRECTEMPLOI »), sinon `null`. */
  companyVia: string | null;
  place: string | null;
  regionName: string | null;
  romeCode: string | null;
  romeLabel: string | null;
  contract: OfferContractView;
  salary: OfferSalaryView;
  /** Date de création de l'offre chez sa source (ISO 8601). */
  publishedAt: string | null;
}

export interface OfferDetailView extends OfferSummaryView {
  description: string | null;
  experience: string | null;
  qualification: string | null;
  sector: string | null;
  workingTime: string | null;
  workStudy: boolean;
  status: 'open' | 'closed';
  /** Dernière actualisation chez sa source (ISO 8601). */
  updatedAt: string | null;
  /** Première et dernière photographie de l'offre par la collecte. */
  firstSeenAt: string;
  lastSeenAt: string;
  closedAt: string | null;
  /** Anomalies de salaire repérées par le pipeline (`below_minimum_wage`…). */
  salaryFlags: string[];
  /**
   * Page de l'offre chez sa source, où postuler : site candidat de France
   * Travail, annonce Adzuna, recherche par référence sur Choisir le service
   * public ; `null` si la source n'en donne pas.
   */
  offerUrl: string | null;
  /** Offre France Travail reprise d'un partenaire : site d'origine, sinon `null`. */
  partnerUrl: string | null;
}

export interface OfferPageView {
  items: OfferSummaryView[];
  total: number;
}

/** Effectif par choix d'un critère, compté sans ce critère (cf. `OfferSearch.without`). */
export interface FacetCountsView {
  /** Offres retenues quand ce critère vaut « tous ». */
  all: number;
  values: { value: string; count: number }[];
}

export interface SalaryStepCountsView {
  all: number;
  steps: { step: number; count: number }[];
}

/** Nombre d'offres que donnerait chaque choix des filtres, les autres restant tels quels. */
export interface OfferFacetsView {
  /** Offres retenues par la recherche entière. */
  total: number;
  /** Par code métier (5 caractères) ; un domaine se compte en sommant ses métiers. */
  rome: FacetCountsView;
  region: FacetCountsView;
  contract: FacetCountsView;
  /** Par source (`france_travail`, `adzuna`…). */
  source: FacetCountsView;
  salaryMin: SalaryStepCountsView;
  salaryMax: SalaryStepCountsView;
}

/**
 * Port de lecture des offres, implémenté sur MongoDB dans `infrastructure/`.
 * Classe abstraite plutôt qu'interface : elle sert aussi de jeton d'injection
 * (comme dans item_scrapper).
 */
export abstract class OfferReadModel {
  abstract search(search: OfferSearch): Promise<OfferPageView>;
  /** Comptes par choix de filtre pour `search` (page ignorée), paliers de salaire `salarySteps`. */
  abstract facets(search: OfferSearch, salarySteps: readonly number[]): Promise<OfferFacetsView>;
  /** Offre ouverte ou fermée ; `null` si la collecte ne l'a jamais vue. */
  abstract findById(id: OfferId): Promise<OfferDetailView | null>;
}
