import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { DEFAULT_HISTORY_DAYS, DEFAULT_TOP_JOBS, MAX_HISTORY_DAYS, MAX_TOP_JOBS } from '../../domain/market-windows';

/** Forme seulement : `DailyStatsScope.create` interprète et valide (cf. MarketScopeQueryDto). */
export class DailyScopeQueryDto {
  @ApiPropertyOptional({ description: 'Code métier ROME', example: 'K2304' })
  @IsOptional()
  @IsString()
  rome?: string;

  @ApiPropertyOptional({ description: 'Code de département INSEE', example: '69' })
  @IsOptional()
  @IsString()
  departement?: string;
}

export class DailyHistoryQueryDto extends DailyScopeQueryDto {
  @ApiPropertyOptional({ description: `Jours de courbe, au plus ${MAX_HISTORY_DAYS}`, default: String(DEFAULT_HISTORY_DAYS) })
  @IsOptional()
  @IsString()
  days?: string;
}

export class DepartementsQueryDto {
  @ApiPropertyOptional({ description: 'Code métier ROME', example: 'K2304' })
  @IsOptional()
  @IsString()
  rome?: string;
}

export class DailyJobsQueryDto {
  @ApiPropertyOptional({ description: 'Code de département INSEE', example: '69' })
  @IsOptional()
  @IsString()
  departement?: string;

  @ApiPropertyOptional({ description: `Nombre de métiers, au plus ${MAX_TOP_JOBS}`, default: String(DEFAULT_TOP_JOBS) })
  @IsOptional()
  @IsString()
  limit?: string;
}
