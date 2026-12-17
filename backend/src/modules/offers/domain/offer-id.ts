import { InvalidOfferId } from './offers.errors';

/**
 * Objet-valeur : identifiant d'une offre, clé `_id` de la collection `offers` :
 * `id` de l'API France Travail (`201BXYZ`), ou identifiant d'une autre source
 * préfixé par elle (`adzuna-4950123456`, `csp-29a2311a369238c3`, cf.
 * pipeline/src/adzuna/translate.py et public_service/translate.py).
 * Alphanumérique et tirets : toute autre forme est refusée avant d'atteindre
 * la base.
 */
export class OfferId {
  private static readonly PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,39})$/;

  private constructor(readonly value: string) {}

  static create(raw: unknown): OfferId {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!OfferId.PATTERN.test(value)) throw new InvalidOfferId(raw);
    return new OfferId(value);
  }
}
