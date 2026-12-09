import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { CONTRACT_CATEGORIES } from 'src/shared/domain/contract-category';
import { DEFAULT_PAGE_SIZE, MAX_PAGE, MAX_PAGE_SIZE, MAX_QUERY_LENGTH, OfferSearchInput } from '../../domain/offer-search';

/**
 * Paramètres de la recherche d'offres. Comme dans item_scrapper, on ne
 * déclare ici que la **forme** (tout arrive en chaîne dans une query string) ;
 * c'est `OfferSearch.create` qui interprète et valide. `whitelist` +
 * `forbidNonWhitelisted` refusent un paramètre inconnu (400) : une faute de
 * frappe ne passe pas pour un filtre ignoré.
 */
export class OfferSearchQueryDto implements OfferSearchInput {
  @ApiPropertyOptional({ description: 'Texte recherché (intitulé, métier, entreprise)', maxLength: MAX_QUERY_LENGTH })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ description: 'Code métier ROME', example: 'K2304' })
  @IsOptional()
  @IsString()
  rome?: string;

  @ApiPropertyOptional({ description: 'Code de région INSEE', example: '84' })
  @IsOptional()
  @IsString()
  region?: string;

  @ApiPropertyOptional({ enum: CONTRACT_CATEGORIES })
  @IsOptional()
  @IsString()
  contract?: string;

  @ApiPropertyOptional({ description: `Page, de 1 à ${MAX_PAGE}`, default: '1' })
  @IsOptional()
  @IsString()
  page?: string;

  @ApiPropertyOptional({ description: `Offres par page, au plus ${MAX_PAGE_SIZE}`, default: String(DEFAULT_PAGE_SIZE) })
  @IsOptional()
  @IsString()
  pageSize?: string;
}
