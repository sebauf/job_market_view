import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';
import { MarketModule } from './modules/market/market.module';
import { OffersModule } from './modules/offers/offers.module';
import { MongoModule } from './shared/infrastructure/mongo/mongo.module';

/**
 * Racine de composition. Un module par contexte (offres, indicateurs du
 * marché) ; les deux premiers imports sont de l'infrastructure transverse.
 */
@Module({
  imports: [ConfigModule, MongoModule, HealthModule, OffersModule, MarketModule],
})
export class AppModule {}
