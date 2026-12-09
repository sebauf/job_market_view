import { Global, Inject, Logger, Module, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Db, MongoClient } from 'mongodb';
import { AppConfig } from 'src/config/app-config';
import { ensureIndexes } from './indexes';
import { MONGO_CLIENT, MONGO_DB } from './mongo.tokens';

/**
 * Connexion MongoDB partagée par tout le backend (@Global : `Db` est une
 * ressource d'infrastructure, pas une dépendance métier).
 *
 * La connexion est établie *pendant* la résolution du provider, donc avant que
 * le serveur HTTP n'écoute : si Mongo est injoignable, le pod ne démarre pas.
 */
@Global()
@Module({
  providers: [
    {
      provide: MONGO_CLIENT,
      inject: [AppConfig],
      useFactory: async (config: AppConfig): Promise<MongoClient> => {
        const client = new MongoClient(config.mongodbUri);
        await client.connect();
        return client;
      },
    },
    {
      provide: MONGO_DB,
      inject: [MONGO_CLIENT, AppConfig],
      useFactory: (client: MongoClient, config: AppConfig): Db => client.db(config.mongodbDatabase),
    },
  ],
  exports: [MONGO_CLIENT, MONGO_DB],
})
export class MongoModule implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(MongoModule.name);

  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(MONGO_CLIENT) private readonly client: MongoClient,
  ) {}

  /**
   * Index créés **sans bloquer le démarrage** — différence voulue avec
   * item_scrapper : sur plusieurs centaines de milliers d'offres, construire
   * l'index texte prend du temps, et un démarrage qui l'attendrait dépasserait
   * le délai de la sonde de vivacité (redémarrage en boucle). Pendant la
   * construction, les écrans répondent, simplement plus lentement ; la
   * recherche texte échoue tant que `offers_text` n'existe pas.
   */
  onApplicationBootstrap(): void {
    ensureIndexes(this.db).then(
      (created) =>
        this.logger.log(created.length > 0 ? `Index créés : ${created.join(', ')}` : 'Index déjà en place.'),
      (error: unknown) =>
        this.logger.error(`Création des index en échec : ${error instanceof Error ? error.message : String(error)}`),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
  }
}
