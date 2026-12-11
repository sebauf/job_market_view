import { ApiProperty } from '@nestjs/swagger';

/**
 * Contrats de sortie du contexte Market (schéma OpenAPI → types du frontend).
 * Jamais instanciées.
 */
export class SalaryResponse {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Médiane du brut annuel équivalent temps plein, en euros ; null sous l’effectif minimal',
    example: 26500,
  })
  median!: number | null;

  @ApiProperty({ description: 'Offres à salaire exploitable', example: 120 })
  sampleSize!: number;

  @ApiProperty({ description: 'Effectif minimal pour publier une médiane', example: 30 })
  minSampleSize!: number;
}

export class ContractShareResponse {
  @ApiProperty({ example: 'cdi' })
  category!: string;

  @ApiProperty({ example: 'CDI' })
  label!: string;

  @ApiProperty()
  count!: number;

  @ApiProperty({ description: 'Part des offres ouvertes, entre 0 et 1', example: 0.42 })
  share!: number;
}

export class MarketOverviewResponse {
  @ApiProperty({ type: String, nullable: true, format: 'date-time', description: 'Début du dernier balayage complet' })
  dataAsOf!: string | null;

  @ApiProperty({ type: String, nullable: true })
  romeCode!: string | null;

  @ApiProperty({ type: String, nullable: true })
  romeLabel!: string | null;

  @ApiProperty({ type: String, nullable: true })
  regionCode!: string | null;

  @ApiProperty()
  openOffers!: number;

  @ApiProperty({ example: 7 })
  recentWindowDays!: number;

  @ApiProperty({ description: 'Offres créées pendant la fenêtre récente' })
  newOffers!: number;

  @ApiProperty({ description: 'Offres fermées pendant la fenêtre récente' })
  closedOffers!: number;

  @ApiProperty({ type: SalaryResponse })
  salary!: SalaryResponse;

  @ApiProperty({ type: [ContractShareResponse] })
  contracts!: ContractShareResponse[];
}

export class TopJobResponse {
  @ApiProperty({ example: 'K2304' })
  romeCode!: string;

  @ApiProperty({ type: String, nullable: true })
  romeLabel!: string | null;

  @ApiProperty()
  openOffers!: number;

  @ApiProperty({ description: 'Offres ouvertes créées pendant la fenêtre récente' })
  newOffers!: number;

  @ApiProperty({ type: SalaryResponse })
  salary!: SalaryResponse;
}

export class TopJobsResponse {
  @ApiProperty({ type: String, nullable: true })
  regionCode!: string | null;

  @ApiProperty({ example: 7 })
  recentWindowDays!: number;

  @ApiProperty({ type: [TopJobResponse] })
  jobs!: TopJobResponse[];
}

export class SalaryTrendPointResponse {
  @ApiProperty({ example: '2026-11' })
  month!: string;

  @ApiProperty()
  offers!: number;

  @ApiProperty({ type: SalaryResponse })
  salary!: SalaryResponse;

  @ApiProperty({ description: 'Mois antérieur au début de la collecte (échantillon partiel)' })
  beforeCollection!: boolean;
}

export class SalaryTrendResponse {
  @ApiProperty({ type: String, nullable: true })
  romeCode!: string | null;

  @ApiProperty({ type: String, nullable: true })
  regionCode!: string | null;

  @ApiProperty({ type: [SalaryTrendPointResponse] })
  points!: SalaryTrendPointResponse[];
}

export class RegionResponse {
  @ApiProperty({ type: String, nullable: true, example: '84' })
  regionCode!: string | null;

  @ApiProperty({ example: 'Auvergne-Rhône-Alpes' })
  regionName!: string;

  @ApiProperty()
  openOffers!: number;

  @ApiProperty({ type: SalaryResponse })
  salary!: SalaryResponse;
}

export class RegionBreakdownResponse {
  @ApiProperty({ type: String, nullable: true })
  romeCode!: string | null;

  @ApiProperty({ type: [RegionResponse] })
  regions!: RegionResponse[];
}

export class RegionOptionResponse {
  @ApiProperty({ example: '84' })
  code!: string;

  @ApiProperty({ example: 'Auvergne-Rhône-Alpes' })
  name!: string;
}

export class ContractOptionResponse {
  @ApiProperty({ example: 'cdi' })
  category!: string;

  @ApiProperty({ example: 'CDI' })
  label!: string;
}

export class MarketFiltersResponse {
  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  dataAsOf!: string | null;

  @ApiProperty({ type: [RegionOptionResponse] })
  regions!: RegionOptionResponse[];

  @ApiProperty({ type: [ContractOptionResponse] })
  contracts!: ContractOptionResponse[];

  @ApiProperty({
    type: [Number],
    description: 'Paliers du filtre de salaire, en euros brut annuel temps plein, croissants',
    example: [20000, 25000, 30000],
  })
  salarySteps!: number[];
}

export class JobTreeJobResponse {
  @ApiProperty({ example: 'K2304' })
  code!: string;

  @ApiProperty({ example: 'Agent / Agente de tri' })
  label!: string;

  @ApiProperty({ example: 812 })
  openOffers!: number;
}

export class JobTreeDomainResponse extends JobTreeJobResponse {
  @ApiProperty({ type: [JobTreeJobResponse] })
  jobs!: JobTreeJobResponse[];
}

export class JobTreeGrandDomainResponse extends JobTreeJobResponse {
  @ApiProperty({ type: [JobTreeDomainResponse] })
  domains!: JobTreeDomainResponse[];
}

export class JobTreeResponse {
  @ApiProperty({ type: [JobTreeGrandDomainResponse] })
  grandDomains!: JobTreeGrandDomainResponse[];
}

export class WorkContextGroupResponse {
  @ApiProperty({ example: 'CONDITIONS_TRAVAIL' })
  category!: string;

  @ApiProperty({ example: 'Conditions de travail' })
  label!: string;

  @ApiProperty({ type: [String], example: ['Possibilité de télétravail'] })
  items!: string[];
}

export class JobSheetResponse {
  @ApiProperty({ example: 'M1805' })
  code!: string;

  @ApiProperty({ example: 'Développeur / Développeuse informatique' })
  label!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Définition ; paragraphes séparés par un saut de ligne' })
  definition!: string | null;

  @ApiProperty({ type: String, nullable: true, description: "Accès à l'emploi (diplômes, expérience)" })
  access!: string | null;

  @ApiProperty({ type: [String], description: 'Autres intitulés du métier' })
  appellations!: string[];

  @ApiProperty({ description: 'Emploi de cadre' })
  executive!: boolean;

  @ApiProperty({ description: 'Accès réglementé (diplôme ou autorisation exigés)' })
  regulated!: boolean;

  @ApiProperty({ type: [String], example: ['Transition numérique'] })
  transitions!: string[];

  @ApiProperty({ description: 'Faux tant que le pipeline n’a pas encore détaillé la fiche : listes ci-dessous vides' })
  detailed!: boolean;

  @ApiProperty({ type: [String], description: 'Compétences principales' })
  skills!: string[];

  @ApiProperty({ type: [WorkContextGroupResponse] })
  workContexts!: WorkContextGroupResponse[];

  @ApiProperty({ type: [String] })
  interests!: string[];

  @ApiProperty({ type: [String] })
  themes!: string[];

  @ApiProperty({ type: String, nullable: true, format: 'date-time', description: "Dernière lecture de l'API ROME" })
  updatedAt!: string | null;
}

export class JobSheetResultResponse {
  @ApiProperty({ example: 'M1805' })
  romeCode!: string;

  @ApiProperty({ type: JobSheetResponse, nullable: true, description: 'Absente tant que le référentiel n’a pas cette fiche' })
  sheet!: JobSheetResponse | null;
}

export class JobseekersFiguresResponse {
  @ApiProperty({ description: 'Offres enregistrées dans le trimestre, toutes sources (France Travail et partenaires)', example: 2440 })
  offersAll!: number;

  @ApiProperty({ description: 'Dont offres déposées à France Travail', example: 30 })
  offersFt!: number;

  @ApiProperty({ description: 'Demandeurs d’emploi en catégories A, B, C en fin de trimestre', example: 370 })
  jobseekersAbc!: number;

  @ApiProperty({ description: 'Dont catégorie A', example: 260 })
  jobseekersA!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Demandeurs A, B, C par offre ; null sous minOffersForRatio offres', example: 0.15 })
  jobseekersPerOffer!: number | null;
}

export class JobseekersDepartementResponse extends JobseekersFiguresResponse {
  @ApiProperty({ example: '75' })
  departementCode!: string;

  @ApiProperty({ example: 'Paris' })
  departementName!: string;
}

export class JobseekersBreakdownResponse {
  @ApiProperty({ example: 'M1805' })
  romeCode!: string;

  @ApiProperty({ type: String, nullable: true, example: '2026T2', description: 'Dernier trimestre publié par France Travail' })
  period!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '2e trimestre 2026' })
  periodLabel!: string | null;

  @ApiProperty({ example: 30, description: 'Offres du trimestre sous lesquelles le ratio n’est pas publié' })
  minOffersForRatio!: number;

  @ApiProperty({ type: JobseekersFiguresResponse, nullable: true, description: 'Somme des départements collectés' })
  total!: JobseekersFiguresResponse | null;

  @ApiProperty({ type: [JobseekersDepartementResponse] })
  departements!: JobseekersDepartementResponse[];
}

export class ProfileItemResponse {
  @ApiProperty({ example: 'Concevoir une application web' })
  label!: string;

  @ApiProperty({ description: 'Part des offres ouvertes qui citent l’élément (0 à 1)', example: 0.5 })
  share!: number;

  @ApiProperty({ description: 'Part des offres ouvertes qui l’exigent (0 à 1)', example: 0.3 })
  requiredShare!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Évolution de la part en points depuis previousDate', example: 4.5 })
  trendPoints!: number | null;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: 'Compétence principale de la fiche ROME (même libellé) ; null hors compétences ou sans fiche détaillée',
  })
  inReferential!: boolean | null;
}

export class ProfileKindResponse {
  @ApiProperty({ enum: ['skills', 'qualities', 'licences', 'languages', 'schedules', 'experience'] })
  kind!: 'skills' | 'qualities' | 'licences' | 'languages' | 'schedules' | 'experience';

  @ApiProperty({ example: 'Compétences' })
  label!: string;

  @ApiProperty({ description: 'Part des offres ouvertes qui renseignent ce genre', example: 0.75 })
  filledShare!: number;

  @ApiProperty({ type: [ProfileItemResponse], description: 'Les plus cités, au plus 10' })
  items!: ProfileItemResponse[];
}

export class RisingItemResponse {
  @ApiProperty({ enum: ['skills', 'qualities', 'licences', 'languages', 'schedules', 'experience'] })
  kind!: 'skills' | 'qualities' | 'licences' | 'languages' | 'schedules' | 'experience';

  @ApiProperty({ example: 'Compétences' })
  kindLabel!: string;

  @ApiProperty({ example: 'Rédiger des tests' })
  label!: string;

  @ApiProperty({ example: 0.25 })
  share!: number;

  @ApiProperty({ description: 'Hausse de la part, en points', example: 5 })
  trendPoints!: number;
}

export class JobProfileResponse {
  @ApiProperty({ example: 'M1805' })
  romeCode!: string;

  @ApiProperty({ type: String, nullable: true, example: '2026-12-11', description: 'Jour de la photographie' })
  date!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '2026-09-12', description: 'Photographie de comparaison des tendances' })
  previousDate!: string | null;

  @ApiProperty({ example: 200 })
  openOffers!: number;

  @ApiProperty({ example: 30, description: 'Offres ouvertes sous lesquelles aucune part n’est publiée' })
  minSample!: number;

  @ApiProperty()
  belowSample!: boolean;

  @ApiProperty({ type: [ProfileKindResponse] })
  kinds!: ProfileKindResponse[];

  @ApiProperty({ type: [RisingItemResponse], description: 'Éléments en hausse d’au moins 3 points, 5 au plus' })
  rising!: RisingItemResponse[];

  @ApiProperty({ type: [String], description: 'Compétences principales de la fiche ROME absentes des plus citées par les offres' })
  referentialNotCited!: string[];
}

export class JobFiguresResponse {
  @ApiProperty({ description: 'Offres ouvertes à la dernière photographie', example: 1200 })
  openOffers!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Salaire médian brut annuel ; null sous 30 offres', example: 42000 })
  salaryMedian!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Demandeurs A, B, C par offre (dernier trimestre) ; null sous 30 offres', example: 0.8 })
  jobseekersPerOffer!: number | null;
}

export class BridgeResponse extends JobFiguresResponse {
  @ApiProperty({ example: 'M1806' })
  romeCode!: string;

  @ApiProperty({ example: 'Conseil et maîtrise d’ouvrage en systèmes d’information' })
  label!: string;

  @ApiProperty({ description: 'Accès réglementé : diplôme ou autorisation exigés' })
  regulated!: boolean;

  @ApiProperty({ description: 'Compétences partagées ÷ compétences des deux fiches (0 à 1)', example: 0.4 })
  similarity!: number;

  @ApiProperty({ type: [String] })
  sharedSkills!: string[];

  @ApiProperty({ type: Number, nullable: true, description: 'Salaire médian de la passerelle moins celui du métier', example: 3000 })
  salaryGap!: number | null;
}

export class JobBridgesResponse {
  @ApiProperty({ example: 'M1805' })
  romeCode!: string;

  @ApiProperty({ type: String, nullable: true, example: '69' })
  departementCode!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '2026-12-11', description: 'Jour de la photographie des offres' })
  date!: string | null;

  @ApiProperty({ description: 'Faux tant que la fiche ROME du métier n’est pas détaillée' })
  detailed!: boolean;

  @ApiProperty({ type: JobFiguresResponse })
  source!: JobFiguresResponse;

  @ApiProperty({ example: 3 })
  minSharedSkills!: number;

  @ApiProperty({ example: 0.15 })
  minSimilarity!: number;

  @ApiProperty({ type: [BridgeResponse] })
  bridges!: BridgeResponse[];
}

export class MarketHistoryPointResponse {
  @ApiProperty({ example: '2026T2' })
  period!: string;

  @ApiProperty({ description: 'Offres enregistrées dans le trimestre, toutes sources', example: 2440 })
  offersAll!: number;

  @ApiProperty({ description: 'Dont offres déposées à France Travail', example: 300 })
  offersFt!: number;

  @ApiProperty({ description: 'Offres enregistrées sur les 12 derniers mois, toutes sources', example: 9800 })
  offersAll12m!: number;

  @ApiProperty({ description: 'Demandeurs d’emploi en catégories A, B, C en fin de trimestre', example: 3700 })
  jobseekersAbc!: number;

  @ApiProperty({ description: 'Dont catégorie A', example: 2600 })
  jobseekersA!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Demandeurs A, B, C par offre ; null sous minOffersForRatio offres', example: 1.5 })
  jobseekersPerOffer!: number | null;

  @ApiProperty({ description: 'Départements qui publient ce trimestre', example: 96 })
  departements!: number;
}

export class YearOverYearResponse {
  @ApiProperty({ example: '2025T2', description: 'Trimestre de comparaison, un an plus tôt' })
  previousPeriod!: string;

  @ApiProperty({ type: Number, nullable: true, description: 'Variation des offres sur 12 mois glissants (0.1 = +10 %)', example: -0.12 })
  offersAll12m!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Variation des demandeurs A, B, C (0.1 = +10 %)', example: 0.05 })
  jobseekersAbc!: number | null;
}

export class MarketHistoryResponse {
  @ApiProperty({ example: 'M1805' })
  romeCode!: string;

  @ApiProperty({ type: String, nullable: true, example: '69', description: 'null : somme des départements collectés' })
  departementCode!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Rhône' })
  departementName!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '2026T2', description: 'Dernier trimestre affiché' })
  latestPeriod!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '2e trimestre 2026' })
  latestPeriodLabel!: string | null;

  @ApiProperty({ type: String, nullable: true, example: null, description: 'Trimestre publié mais encore en cours de relecture, pas affiché' })
  pendingPeriod!: string | null;

  @ApiProperty({ example: 30 })
  minOffersForRatio!: number;

  @ApiProperty({ type: [MarketHistoryPointResponse], description: 'Du plus ancien au plus récent, depuis 2021T1' })
  points!: MarketHistoryPointResponse[];

  @ApiProperty({ type: YearOverYearResponse, nullable: true })
  yearOverYear!: YearOverYearResponse | null;
}

export class HiringCompaniesDepartementResponse {
  @ApiProperty({ example: '75' })
  departementCode!: string;

  @ApiProperty({ type: String, nullable: true, example: 'Paris' })
  departementName!: string | null;

  @ApiProperty({ example: 'M1805' })
  romeCode!: string;

  @ApiProperty({ description: 'Entreprises à fort potentiel d’embauche dans les 6 mois (La Bonne Boite)', example: 420 })
  companies!: number;

  @ApiProperty({ description: 'Employeurs distincts qui publient une offre ouverte chez nous, intermédiaires exclus', example: 85 })
  publishers!: number;

  @ApiProperty({ description: 'Offres ouvertes chez nous à la dernière photographie', example: 1200 })
  openOffers!: number;

  @ApiProperty({ example: '2026-12-10', description: 'Jour du relevé La Bonne Boite' })
  fetchedOn!: string;
}

export class HiringCompaniesResponse {
  @ApiProperty({ example: 'M1805' })
  romeCode!: string;

  @ApiProperty({ example: 30, description: 'Offres ouvertes sous lesquelles un département n’est pas relevé' })
  minOpenOffers!: number;

  @ApiProperty({ type: String, nullable: true, example: '2026-12-10', description: 'Relevé le plus récent' })
  fetchedOn!: string | null;

  @ApiProperty({ example: 550, description: 'Entreprises susceptibles de recruter, somme des départements relevés' })
  totalCompanies!: number;

  @ApiProperty({ type: [HiringCompaniesDepartementResponse], description: 'Par nombre d’entreprises décroissant' })
  departements!: HiringCompaniesDepartementResponse[];
}

export class JobAccessDurationResponse {
  @ApiProperty({ example: 'SUP1M', description: 'Code de durée d’emploi (nomenclature DUREEEMP)' })
  code!: string;

  @ApiProperty({ example: 'Emploi > 1 mois' })
  label!: string;

  @ApiProperty({ example: 150, description: 'Retours à l’emploi, somme des départements' })
  count!: number;

  @ApiProperty({ type: Number, nullable: true, example: 42.9, description: 'Taux en %, pondéré ; null sous minCohort demandeurs estimés' })
  rate!: number | null;
}

export class JobAccessDepartementResponse {
  @ApiProperty({ example: '75' })
  departementCode!: string;

  @ApiProperty({ example: 'Paris' })
  departementName!: string;

  @ApiProperty({ type: Number, nullable: true, example: 120, description: 'Retours en emploi de plus d’un mois' })
  count!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 40, description: 'Taux d’accès à un emploi de plus d’un mois, en % ; null sous minCohort' })
  rate!: number | null;
}

export class JobAccessResponse {
  @ApiProperty({ example: 'M1805' })
  romeCode!: string;

  @ApiProperty({ type: String, nullable: true, example: '2025T4', description: 'Dernière période publiée (trimestre ou année)' })
  period!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '4e trimestre 2025' })
  periodLabel!: string | null;

  @ApiProperty({ example: 30, description: 'Demandeurs estimés sous lesquels un taux n’est pas publié' })
  minCohort!: number;

  @ApiProperty({ example: 'SUP1M', description: 'Durée d’emploi mise en avant' })
  mainDuration!: string;

  @ApiProperty({ type: [JobAccessDurationResponse], description: 'Toutes durées, la principale en tête' })
  durations!: JobAccessDurationResponse[];

  @ApiProperty({ type: [JobAccessDepartementResponse], description: 'Par taux décroissant' })
  departements!: JobAccessDepartementResponse[];
}
