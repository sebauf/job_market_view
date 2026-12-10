import { ApiProperty } from '@nestjs/swagger';

/**
 * Contrats de sortie de la photographie quotidienne (schéma OpenAPI → types
 * du frontend). Jamais instanciées.
 */
export class DistributionResponse {
  @ApiProperty({ description: 'Effectif de la distribution', example: 120 })
  sampleSize!: number;

  @ApiProperty({ type: Number, nullable: true, example: 12.5 })
  median!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: '1er quartile' })
  q1!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: '3e quartile' })
  q3!: number | null;
}

export class AgeDistributionResponse extends DistributionResponse {
  @ApiProperty({ type: Number, nullable: true, description: 'Part des offres en ligne depuis plus de 30 jours, entre 0 et 1' })
  over30DaysShare!: number | null;
}

export class SalaryDistributionResponse extends DistributionResponse {
  @ApiProperty({ description: 'Effectif minimal pour publier médiane et quartiles (null en dessous)', example: 30 })
  minSampleSize!: number;
}

export class DailyFiguresResponse {
  @ApiProperty({ description: 'Offres ouvertes au moment de la photographie' })
  openOffers!: number;

  @ApiProperty({ description: 'Offres vues pour la première fois depuis la photographie précédente' })
  newOffers!: number;

  @ApiProperty({ description: 'Offres fermées depuis la photographie précédente' })
  closedOffers!: number;

  @ApiProperty({ type: AgeDistributionResponse, description: 'Âge des offres ouvertes, en jours depuis leur création' })
  age!: AgeDistributionResponse;

  @ApiProperty({ type: DistributionResponse, description: 'Durée de vie des offres fermées, en jours' })
  lifetime!: DistributionResponse;

  @ApiProperty({ type: SalaryDistributionResponse, description: 'Brut annuel équivalent temps plein, en euros' })
  salary!: SalaryDistributionResponse;
}

export class DailyPhotoResponse {
  @ApiProperty({ type: String, nullable: true, example: '2026-12-10', description: 'Jour de la photographie' })
  date!: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time', description: 'Début du balayage photographié' })
  asOf!: string | null;

  @ApiProperty({ type: Boolean, nullable: true, description: 'false : balayage incomplet ce jour-là' })
  scanComplete!: boolean | null;
}

export class DailySnapshotResponse extends DailyPhotoResponse {
  @ApiProperty({ type: String, nullable: true })
  romeCode!: string | null;

  @ApiProperty({ type: String, nullable: true })
  romeLabel!: string | null;

  @ApiProperty({ type: String, nullable: true })
  departementCode!: string | null;

  @ApiProperty({ type: String, nullable: true })
  departementName!: string | null;

  @ApiProperty({ type: DailyFiguresResponse, nullable: true })
  figures!: DailyFiguresResponse | null;
}

export class DepartementStatsResponse {
  @ApiProperty({ example: '69', description: '`unknown` pour les offres sans département précis' })
  departementCode!: string;

  @ApiProperty({ example: 'Rhône' })
  departementName!: string;

  @ApiProperty({ type: DailyFiguresResponse })
  figures!: DailyFiguresResponse;
}

export class DepartementBreakdownResponse extends DailyPhotoResponse {
  @ApiProperty({ type: String, nullable: true })
  romeCode!: string | null;

  @ApiProperty({ type: [DepartementStatsResponse] })
  departements!: DepartementStatsResponse[];
}

export class DailyJobResponse {
  @ApiProperty({ example: 'K2304', description: '`unknown` pour les offres sans code ROME' })
  romeCode!: string;

  @ApiProperty({ type: String, nullable: true })
  romeLabel!: string | null;

  @ApiProperty({ type: DailyFiguresResponse })
  figures!: DailyFiguresResponse;
}

export class DailyJobsResponse extends DailyPhotoResponse {
  @ApiProperty({ type: String, nullable: true })
  departementCode!: string | null;

  @ApiProperty({ description: 'Métiers présents ce jour-là, avant la limite' })
  totalJobs!: number;

  @ApiProperty({ type: [DailyJobResponse] })
  jobs!: DailyJobResponse[];
}

export class DailyHistoryPointResponse {
  @ApiProperty({ example: '2026-12-10' })
  date!: string;

  @ApiProperty()
  scanComplete!: boolean;

  @ApiProperty({ type: DailyFiguresResponse })
  figures!: DailyFiguresResponse;
}

export class DailyHistoryResponse {
  @ApiProperty({ type: String, nullable: true })
  romeCode!: string | null;

  @ApiProperty({ type: String, nullable: true })
  departementCode!: string | null;

  @ApiProperty({ example: 90 })
  days!: number;

  @ApiProperty({ type: [DailyHistoryPointResponse] })
  points!: DailyHistoryPointResponse[];
}
