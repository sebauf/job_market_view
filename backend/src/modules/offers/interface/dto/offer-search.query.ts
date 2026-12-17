import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { CONTRACT_CATEGORIES } from 'src/shared/domain/contract-category';
import { OFFER_SOURCE_CODES } from 'src/shared/domain/offer-source';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE,
  MAX_PAGE_SIZE,
  MAX_QUERY_LENGTH,
  MAX_ROME_SELECTIONS,
  MAX_SALARY_BOUND,
  OfferSearchInput,
} from '../../domain/offer-search';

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

  @ApiPropertyOptional({
    description:
      `Codes ROME séparés par des virgules, au plus ${MAX_ROME_SELECTIONS} : grand domaine (K), ` +
      'domaine professionnel (K23) ou métier (K2304). Une offre est retenue si son métier appartient à l’un d’eux.',
    example: 'K23,M1805',
  })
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

  @ApiPropertyOptional({
    description:
      `Borne basse du salaire, en euros brut annuel temps plein (0 à ${MAX_SALARY_BOUND}). ` +
      'Retient les offres dont la fourchette chevauche celle demandée, à salaire exploitable seulement.',
    example: '30000',
  })
  @IsOptional()
  @IsString()
  salaryMin?: string;

  @ApiPropertyOptional({
    description: `Borne haute du salaire, en euros brut annuel temps plein (0 à ${MAX_SALARY_BOUND}).`,
    example: '45000',
  })
  @IsOptional()
  @IsString()
  salaryMax?: string;

  @ApiPropertyOptional({ enum: OFFER_SOURCE_CODES, description: 'Site qui publie l’offre ; absent = toutes les sources' })
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional({ description: `Page, de 1 à ${MAX_PAGE}`, default: '1' })
  @IsOptional()
  @IsString()
  page?: string;

  @ApiPropertyOptional({ description: `Offres par page, au plus ${MAX_PAGE_SIZE}`, default: String(DEFAULT_PAGE_SIZE) })
  @IsOptional()
  @IsString()
  pageSize?: string;
}
