import { InvalidOfferId } from './offers.errors';

/**
 * Objet-valeur : identifiant d'une offre chez France Travail (`id` de l'API,
 * par exemple `201BXYZ`), clé `_id` de la collection `offers`. Alphanumérique :
 * toute autre forme est refusée avant d'atteindre la base.
 */
export class OfferId {
  private static readonly PATTERN = /^[A-Za-z0-9]{1,20}$/;

  private constructor(readonly value: string) {}

  static create(raw: unknown): OfferId {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!OfferId.PATTERN.test(value)) throw new InvalidOfferId(raw);
    return new OfferId(value);
  }
}
