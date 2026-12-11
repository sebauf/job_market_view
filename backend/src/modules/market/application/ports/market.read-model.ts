import { FtMarketCouple } from '../../domain/ft-market';
import { FtMarketCoupleSeries } from '../../domain/ft-market-history';
import { HiringCompaniesCouple } from '../../domain/hiring-companies';
import { JobAccessCouple } from '../../domain/job-access';
import { JobSkills } from '../../domain/job-bridges';
import { JobProfileSnapshot } from '../../domain/job-profile';
import { JobSheet } from '../../domain/job-sheet';
import { RomeOfferCount, RomeReferentialNode } from '../../domain/job-tree';
import { MarketScope } from '../../domain/market-scope';

/** Médiane brute (non masquée) et nombre d'offres à salaire exploitable qui la portent. */
export interface SalarySample {
  median: number | null;
  sampleSize: number;
}

export interface ScanDates {
  /** Début du tout premier balayage : la collecte n'a rien vu avant. */
  first: Date | null;
  /** Début du dernier balayage **complet** : date de la photographie affichée. */
  latestComplete: Date | null;
}

export interface OpenStockStats {
  openOffers: number;
  salary: SalarySample;
  contracts: { category: string; count: number }[];
}

export interface JobStats {
  romeCode: string;
  romeLabel: string | null;
  openOffers: number;
  newOffers: number;
  salary: SalarySample;
}

export interface MonthStats {
  /** `AAAA-MM`, mois de création chez France Travail. */
  month: string;
  offers: number;
  salary: SalarySample;
}

export interface RegionStats {
  regionCode: string | null;
  regionName: string | null;
  openOffers: number;
  salary: SalarySample;
}

/**
 * Port de lecture des agrégats, calculés sur `offers` (et `ingestion_runs`
 * pour les dates de collecte). Les valeurs sont **brutes** : masquer une
 * médiane, calculer une part, nommer une catégorie se fait dans les queries.
 */
export abstract class MarketReadModel {
  abstract scanDates(): Promise<ScanDates>;
  abstract openStock(scope: MarketScope): Promise<OpenStockStats>;
  /** Offres créées depuis `since`, ouvertes ou déjà fermées. */
  abstract countPublishedSince(scope: MarketScope, since: Date): Promise<number>;
  abstract countClosedSince(scope: MarketScope, since: Date): Promise<number>;
  /** Métiers classés par offres ouvertes décroissantes ; `newOffers` = ouvertes créées depuis `since`. */
  abstract topJobs(scope: MarketScope, since: Date, limit: number): Promise<JobStats[]>;
  /** Offres créées à partir du mois `fromMonth` (`AAAA-MM`), par mois, fermées comprises. */
  abstract monthlySalaries(scope: MarketScope, fromMonth: string): Promise<MonthStats[]>;
  abstract regions(scope: MarketScope): Promise<RegionStats[]>;
  /** Libellé d'un code ROME tel que publié dans les offres, `null` si aucune offre ne le porte. */
  abstract romeLabel(romeCode: string): Promise<string | null>;
  /** Tous les nœuds du référentiel ROME recopié par le pipeline ; vide tant qu'il n'a pas tourné. */
  abstract romeReferential(): Promise<RomeReferentialNode[]>;
  /** Offres ouvertes par code ROME, toute la France. */
  abstract openOffersByRome(): Promise<RomeOfferCount[]>;
  /** Fiche ROME 4.0 recopiée par le pipeline ; `null` si le code n'y est pas (encore). */
  abstract jobSheet(romeCode: string): Promise<JobSheet | null>;
  /** Offres et demandeurs France Travail d'un métier, un élément par département collecté. */
  abstract ftMarketCouples(romeCode: string): Promise<FtMarketCouple[]>;
  /** Historique trimestriel France Travail du métier, un élément par département collecté. */
  abstract ftMarketSeries(romeCode: string): Promise<FtMarketCoupleSeries[]>;
  /** Dernière photographie du profil des offres d'un métier (`job_profiles_daily`) ; `null` si aucune. */
  /** Comptes La Bonne Boite du métier, couples lus seulement. */
  abstract hiringCompanies(romeCode: string): Promise<HiringCompaniesCouple[]>;
  /** Accès à l'emploi des demandeurs du métier, un élément par département collecté. */
  abstract jobAccess(romeCode: string): Promise<JobAccessCouple[]>;
  abstract latestJobProfile(romeCode: string): Promise<JobProfileSnapshot | null>;
  /** Photographie la plus récente datée au plus du jour `day` (`AAAA-MM-JJ`) ; `null` si aucune. */
  abstract jobProfileOnOrBefore(romeCode: string, day: string): Promise<JobProfileSnapshot | null>;
  /** Compétences principales de toutes les fiches ROME déjà détaillées par le pipeline. */
  abstract jobSkillsCatalog(): Promise<JobSkills[]>;
}
