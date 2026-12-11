import { ApiProperty } from '@nestjs/swagger';
import { CONTRACT_CATEGORIES } from 'src/shared/domain/contract-category';

/**
 * Contrats de sortie du contexte Offers. Des classes uniquement pour que
 * @nestjs/swagger en dérive le schéma OpenAPI, d'où le frontend génère ses
 * types (`npm run gen:api`). Jamais instanciées.
 */
export class OfferContractResponse {
  @ApiProperty({ example: 'cdd', description: `Catégorie normalisée : ${CONTRACT_CATEGORIES.join(', ')}` })
  category!: string;

  @ApiProperty({ example: 'CDD' })
  label!: string;

  @ApiProperty({ type: String, nullable: true, example: 'CDD - 6 Mois' })
  detail!: string | null;
}

export class OfferSalaryResponse {
  @ApiProperty({ type: String, nullable: true, example: 'Mensuel de 1800.0 Euros à 2000.0 Euros' })
  label!: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Brut annuel équivalent temps plein (35 h), en euros' })
  fullTimeAnnualMin!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  fullTimeAnnualMax!: number | null;
}

export class OfferSummaryResponse {
  @ApiProperty({ example: '201ABCD' })
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Nom publié ; `null` si l’offre ne le donne pas' })
  company!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'DIRECTEMPLOI',
    description: 'Sans nom d’entreprise : partenaire qui a transmis l’offre, sinon `null`',
  })
  companyVia!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '69 - Lyon 3e Arrondissement' })
  place!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Auvergne-Rhône-Alpes' })
  regionName!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'K2304' })
  romeCode!: string | null;

  @ApiProperty({ type: String, nullable: true })
  romeLabel!: string | null;

  @ApiProperty({ type: OfferContractResponse })
  contract!: OfferContractResponse;

  @ApiProperty({ type: OfferSalaryResponse })
  salary!: OfferSalaryResponse;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  publishedAt!: string | null;
}

export class OfferSearchResponse {
  @ApiProperty({ type: [OfferSummaryResponse] })
  items!: OfferSummaryResponse[];

  @ApiProperty({ description: 'Offres ouvertes correspondant à la recherche' })
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  pageSize!: number;

  @ApiProperty({ description: 'Pages accessibles (plafonné)' })
  pageCount!: number;
}

export class OfferDetailResponse extends OfferSummaryResponse {
  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: String, nullable: true })
  experience!: string | null;

  @ApiProperty({ type: String, nullable: true })
  qualification!: string | null;

  @ApiProperty({ type: String, nullable: true })
  sector!: string | null;

  @ApiProperty({ type: String, nullable: true })
  workingTime!: string | null;

  @ApiProperty()
  workStudy!: boolean;

  @ApiProperty({ enum: ['open', 'closed'] })
  status!: 'open' | 'closed';

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  updatedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  firstSeenAt!: string;

  @ApiProperty({ format: 'date-time' })
  lastSeenAt!: string;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  closedAt!: string | null;

  @ApiProperty({ type: [String], example: ['assumed_full_time'] })
  salaryFlags!: string[];

  @ApiProperty({ example: 'https://candidat.francetravail.fr/offres/recherche/detail/201ABCD' })
  franceTravailUrl!: string;

  @ApiProperty({ type: String, nullable: true })
  partnerUrl!: string | null;
}

export class FacetValueCountResponse {
  @ApiProperty({ example: 'K2304', description: 'Code métier, code de région ou catégorie de contrat' })
  value!: string;

  @ApiProperty({ example: 1234 })
  count!: number;
}

export class FacetCountsResponse {
  @ApiProperty({ description: 'Offres retenues quand ce critère vaut « tous »' })
  all!: number;

  @ApiProperty({ type: [FacetValueCountResponse] })
  values!: FacetValueCountResponse[];
}

export class SalaryStepCountResponse {
  @ApiProperty({ example: 30000, description: 'Palier, en euros brut annuel temps plein' })
  step!: number;

  @ApiProperty()
  count!: number;
}

export class SalaryStepCountsResponse {
  @ApiProperty({ description: 'Offres retenues sans cette borne' })
  all!: number;

  @ApiProperty({ type: [SalaryStepCountResponse] })
  steps!: SalaryStepCountResponse[];
}

export class OfferFacetsResponse {
  @ApiProperty({ description: 'Offres retenues par la recherche entière' })
  total!: number;

  @ApiProperty({ type: FacetCountsResponse, description: 'Par code métier ; un domaine se compte en sommant ses métiers' })
  rome!: FacetCountsResponse;

  @ApiProperty({ type: FacetCountsResponse })
  region!: FacetCountsResponse;

  @ApiProperty({ type: FacetCountsResponse })
  contract!: FacetCountsResponse;

  @ApiProperty({ type: SalaryStepCountsResponse, description: 'Si `salaryMin` valait chaque palier' })
  salaryMin!: SalaryStepCountsResponse;

  @ApiProperty({ type: SalaryStepCountsResponse, description: 'Si `salaryMax` valait chaque palier' })
  salaryMax!: SalaryStepCountsResponse;
}
