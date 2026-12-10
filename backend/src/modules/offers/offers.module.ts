import { Module } from '@nestjs/common';
import { OfferReadModel } from './application/ports/offer.read-model';
import { CLOCK, systemClock } from 'src/shared/infrastructure/clock/clock';
import { GetOfferFacetsQuery } from './application/queries/get-offer-facets.query';
import { GetOfferQuery } from './application/queries/get-offer.query';
import { SearchOffersQuery } from './application/queries/search-offers.query';
import { MongoOfferReadModel } from './infrastructure/mongo-offer.read-model';
import { OffersController } from './interface/offers.controller';

/**
 * Contexte Offers — entièrement en lecture. `offers` est écrite par le
 * pipeline : aucun agrégat, aucun repository, aucun invariant à défendre ici.
 */
@Module({
  controllers: [OffersController],
  providers: [
    SearchOffersQuery,
    GetOfferQuery,
    GetOfferFacetsQuery,
    { provide: CLOCK, useValue: systemClock },
    { provide: OfferReadModel, useClass: MongoOfferReadModel },
  ],
})
export class OffersModule {}
