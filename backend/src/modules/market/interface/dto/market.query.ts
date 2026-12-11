import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { DEFAULT_TOP_JOBS, MAX_TOP_JOBS } from '../../domain/market-windows';

/** Forme seulement : `MarketScope.create` interprète et valide (cf. OfferSearchQueryDto). */
export class MarketScopeQueryDto {
  @ApiPropertyOptional({ description: 'Code métier ROME', example: 'K2304' })
  @IsOptional()
  @IsString()
  rome?: string;

  @ApiPropertyOptional({ description: 'Code de région INSEE', example: '84' })
  @IsOptional()
  @IsString()
  region?: string;
}

export class TopJobsQueryDto {
  @ApiPropertyOptional({ description: 'Code de région INSEE', example: '84' })
  @IsOptional()
  @IsString()
  region?: string;

  @ApiPropertyOptional({ description: `Nombre de métiers, au plus ${MAX_TOP_JOBS}`, default: String(DEFAULT_TOP_JOBS) })
  @IsOptional()
  @IsString()
  limit?: string;
}

export class RegionsQueryDto {
  @ApiPropertyOptional({ description: 'Code métier ROME', example: 'K2304' })
  @IsOptional()
  @IsString()
  rome?: string;
}

export class JobSheetQueryDto {
  @ApiProperty({ description: 'Code métier ROME', example: 'M1805' })
  @IsString()
  rome!: string;
}

export class JobInDepartementQueryDto extends JobSheetQueryDto {
  @ApiPropertyOptional({ description: 'Code de département INSEE : chiffres du département plutôt que de la France', example: '69' })
  @IsOptional()
  @IsString()
  departement?: string;
}
