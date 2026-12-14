import { Module } from '@nestjs/common';
import { AppConfig } from 'src/config/app-config';
import { OfferReadModel } from './application/ports/offer.read-model';
import { CLOCK, systemClock } from 'src/shared/infrastructure/clock/clock';
import { GetOfferFacetsQuery } from './application/queries/get-offer-facets.query';
import { GetOfferQuery } from './application/queries/get-offer.query';
import { InterpretQuestionQuery } from './application/queries/interpret-question.query';
import { SearchOffersQuery } from './application/queries/search-offers.query';
import { QuestionInterpreter } from './application/ports/question-interpreter';
import { MongoOfferReadModel } from './infrastructure/mongo-offer.read-model';
import { DisabledQuestionInterpreter, OllamaQuestionInterpreter } from './infrastructure/ollama-question-interpreter';
import { OffersController } from './interface/offers.controller';

/**
 * Contexte Offers — entièrement en lecture. `offers` est écrite par le
 * pipeline : aucun agrégat, aucun repository, aucun invariant à défendre ici.
 * La recherche en langage naturel passe par un modèle local (Ollama), éteint
 * tant que `LLM_URL` n'est pas configurée.
 */
@Module({
  controllers: [OffersController],
  providers: [
    SearchOffersQuery,
    GetOfferQuery,
    GetOfferFacetsQuery,
    InterpretQuestionQuery,
    {
      provide: QuestionInterpreter,
      inject: [AppConfig],
      useFactory: (config: AppConfig): QuestionInterpreter =>
        config.llm === null ? new DisabledQuestionInterpreter() : new OllamaQuestionInterpreter(config.llm),
    },
    { provide: CLOCK, useValue: systemClock },
    { provide: OfferReadModel, useClass: MongoOfferReadModel },
  ],
})
export class OffersModule {}
