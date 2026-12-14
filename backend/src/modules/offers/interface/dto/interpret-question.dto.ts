import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { ASKABLE_CONTRACTS, MAX_QUESTION_LENGTH } from '../../domain/natural-search';

/** Forme seulement : `parseQuestion` valide (cf. `OfferSearchQueryDto`). */
export class InterpretQuestionQueryDto {
  @ApiPropertyOptional({
    description: `Recherche en langage naturel, au plus ${MAX_QUESTION_LENGTH} caractères`,
    example: 'CDI de développeur Python à Lyon, au moins 45k',
  })
  @IsOptional()
  @IsString()
  question?: string;
}

export class SearchCriteriaResponse {
  @ApiProperty({ type: String, nullable: true, example: 'développeur python', description: 'Paramètre `q` de /offers' })
  q!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '84', description: 'Code INSEE de région' })
  region!: string | null;

  @ApiProperty({ type: String, nullable: true, enum: ASKABLE_CONTRACTS })
  contract!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 45000, description: 'Euros brut annuel temps plein' })
  salaryMin!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  salaryMax!: number | null;
}

export class InterpretationResponse {
  @ApiProperty({ description: 'Question telle qu’interprétée (espaces réduits)' })
  question!: string;

  @ApiProperty({ type: SearchCriteriaResponse })
  criteria!: SearchCriteriaResponse;

  @ApiProperty({
    type: [String],
    description: 'Propositions du modèle écartées par la validation, en clair',
    example: ['région inconnue : Lyonnais'],
  })
  ignored!: string[];

  @ApiProperty({ type: String, nullable: true, example: 'ministral-3:3b' })
  model!: string | null;
}
