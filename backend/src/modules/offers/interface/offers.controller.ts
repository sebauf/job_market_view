import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GetOfferFacetsQuery } from '../application/queries/get-offer-facets.query';
import { GetOfferQuery } from '../application/queries/get-offer.query';
import { SearchOffersQuery } from '../application/queries/search-offers.query';
import { OfferDetailResponse, OfferFacetsResponse, OfferSearchResponse } from './dto/offer.response';
import { OfferSearchQueryDto } from './dto/offer-search.query';

/**
 * Authentifié (garde globale) mais pas filtré par utilisateur : les offres
 * sont un stock commun.
 */
@ApiBearerAuth()
@ApiTags('offers')
@Controller('offers')
export class OffersController {
  constructor(
    private readonly searchOffers: SearchOffersQuery,
    private readonly getOffer: GetOfferQuery,
    private readonly getFacets: GetOfferFacetsQuery,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Offres ouvertes, filtrées et paginées, les plus récentes d’abord' })
  @ApiResponse({ status: 200, type: OfferSearchResponse })
  @ApiResponse({ status: 400, description: 'Paramètre de recherche invalide' })
  search(@Query() query: OfferSearchQueryDto): Promise<OfferSearchResponse> {
    return this.searchOffers.execute(query);
  }

  // Déclarée avant `:id`, sinon « facets » serait lu comme un identifiant d'offre.
  @Get('facets')
  @ApiOperation({
    summary: 'Nombre d’offres que donnerait chaque choix des filtres, les autres restant tels quels',
    description:
      'Mêmes paramètres que la recherche (page ignorée). Chaque critère est compté sans lui-même : ' +
      'les métiers sous la région, le contrat, le salaire et le texte choisis, mais sans les métiers déjà cochés.',
  })
  @ApiResponse({ status: 200, type: OfferFacetsResponse })
  @ApiResponse({ status: 400, description: 'Paramètre de recherche invalide' })
  facets(@Query() query: OfferSearchQueryDto): Promise<OfferFacetsResponse> {
    return this.getFacets.execute(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Détail d’une offre, ouverte ou fermée' })
  @ApiParam({ name: 'id', example: '201ABCD' })
  @ApiResponse({ status: 200, type: OfferDetailResponse })
  @ApiResponse({ status: 400, description: 'Identifiant mal formé' })
  @ApiResponse({ status: 404, description: 'Offre inconnue' })
  get(@Param('id') id: string): Promise<OfferDetailResponse> {
    return this.getOffer.execute(id);
  }
}
