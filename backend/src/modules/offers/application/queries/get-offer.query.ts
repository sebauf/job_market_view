import { Injectable } from '@nestjs/common';
import { OfferId } from '../../domain/offer-id';
import { OfferNotFound } from '../../domain/offers.errors';
import { OfferDetailView, OfferReadModel } from '../ports/offer.read-model';

/**
 * Détail d'une offre, ouverte **ou fermée** : un lien gardé dans l'app doit
 * encore mener quelque part après la fermeture de l'offre.
 */
@Injectable()
export class GetOfferQuery {
  constructor(private readonly offers: OfferReadModel) {}

  async execute(rawId: unknown): Promise<OfferDetailView> {
    const id = OfferId.create(rawId);
    const offer = await this.offers.findById(id);
    if (offer === null) throw new OfferNotFound(id.value);
    return offer;
  }
}
