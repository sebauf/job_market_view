import { Inject, Injectable } from '@nestjs/common';
import { Collection, Db } from 'mongodb';
import { TtlCache } from 'src/shared/infrastructure/cache/ttl-cache';
import { CLOCK, Clock } from 'src/shared/infrastructure/clock/clock';
import { MONGO_DB } from 'src/shared/infrastructure/mongo/mongo.tokens';
import {
  OfferDetailView,
  OfferFacetsView,
  OfferPageView,
  OfferReadModel,
} from '../application/ports/offer.read-model';
import { OfferId } from '../domain/offer-id';
import { OfferSearch } from '../domain/offer-search';
import { OfferDocument } from './offer.document';
import { countByPipeline, salaryStepsPipeline, toStepCounts, toValueCounts } from './offer.facets';
import { offerSearchFilter } from './offer.filter';
import { toOfferDetail, toOfferSummary } from './offer.mapper';

/**
 * Champs lus pour une liste : la description (plusieurs Ko par offre) reste en
 * base, elle n'est servie que par le détail.
 */
const SUMMARY_PROJECTION = { 'payload.description': 0 } as const;

/**
 * Durée de vie des comptes par choix en mémoire : 10 minutes, comme les
 * agrégats du marché (le stock ne change qu'une fois par nuit). Une même
 * combinaison de filtres, rouverte ou partagée, ne refait pas les calculs.
 */
export const FACETS_CACHE_TTL_MS = 10 * 60 * 1000;

@Injectable()
export class MongoOfferReadModel extends OfferReadModel {
  private readonly offers: Collection<OfferDocument>;
  private readonly facetsCache: TtlCache;

  constructor(@Inject(MONGO_DB) db: Db, @Inject(CLOCK) clock: Clock) {
    super();
    this.offers = db.collection<OfferDocument>('offers');
    this.facetsCache = new TtlCache(FACETS_CACHE_TTL_MS, clock);
  }

  async search(search: OfferSearch): Promise<OfferPageView> {
    const filter = offerSearchFilter(search);
    const [docs, total] = await Promise.all([
      this.offers
        .find(filter, { projection: SUMMARY_PROJECTION })
        // Les plus récentes d'abord ; `_id` départage les offres créées à la
        // même seconde, pour qu'une page ne répète pas la précédente.
        .sort({ 'payload.dateCreation': -1, _id: 1 })
        .skip(search.skip)
        .limit(search.pageSize)
        .toArray(),
      this.offers.countDocuments(filter),
    ]);
    return { items: docs.map(toOfferSummary), total };
  }

  /**
   * Sept requêtes en parallèle (total, métiers, régions, contrats, sources,
   * deux bornes de salaire), chacune servie par l'index couvrant
   * `offer_facets_source`.
   */
  facets(search: OfferSearch, salarySteps: readonly number[]): Promise<OfferFacetsView> {
    return this.facetsCache.get(`${search.criteriaKey}|${salarySteps.join(',')}`, async () => {
      const [total, rome, region, contract, source, salaryMin, salaryMax] = await Promise.all([
        this.offers.countDocuments(offerSearchFilter(search)),
        this.offers.aggregate(countByPipeline(search, 'rome')).toArray(),
        this.offers.aggregate(countByPipeline(search, 'region')).toArray(),
        this.offers.aggregate(countByPipeline(search, 'contract')).toArray(),
        this.offers.aggregate(countByPipeline(search, 'source')).toArray(),
        this.offers.aggregate(salaryStepsPipeline(search, 'salaryMin', salarySteps)).toArray(),
        this.offers.aggregate(salaryStepsPipeline(search, 'salaryMax', salarySteps)).toArray(),
      ]);
      return {
        total,
        rome: toValueCounts(rome),
        region: toValueCounts(region),
        contract: toValueCounts(contract),
        source: toValueCounts(source),
        salaryMin: toStepCounts(salaryMin[0], salarySteps),
        salaryMax: toStepCounts(salaryMax[0], salarySteps),
      };
    });
  }

  async findById(id: OfferId): Promise<OfferDetailView | null> {
    const doc = await this.offers.findOne({ _id: id.value });
    return doc === null ? null : toOfferDetail(doc);
  }
}
