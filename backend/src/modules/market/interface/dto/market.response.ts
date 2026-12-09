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
}
