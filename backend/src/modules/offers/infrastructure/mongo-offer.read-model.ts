import { Inject, Injectable } from '@nestjs/common';
import { Collection, Db } from 'mongodb';
import { MONGO_DB } from 'src/shared/infrastructure/mongo/mongo.tokens';
import {
  OfferDetailView,
  OfferPageView,
  OfferReadModel,
} from '../application/ports/offer.read-model';
import { OfferId } from '../domain/offer-id';
import { OfferSearch } from '../domain/offer-search';
import { OfferDocument } from './offer.document';
import { offerSearchFilter } from './offer.filter';
import { toOfferDetail, toOfferSummary } from './offer.mapper';

/**
 * Champs lus pour une liste : la description (plusieurs Ko par offre) reste en
 * base, elle n'est servie que par le détail.
 */
const SUMMARY_PROJECTION = { 'payload.description': 0 } as const;

@Injectable()
export class MongoOfferReadModel extends OfferReadModel {
  private readonly offers: Collection<OfferDocument>;

  constructor(@Inject(MONGO_DB) db: Db) {
    super();
    this.offers = db.collection<OfferDocument>('offers');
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

  async findById(id: OfferId): Promise<OfferDetailView | null> {
    const doc = await this.offers.findOne({ _id: id.value });
    return doc === null ? null : toOfferDetail(doc);
  }
}
