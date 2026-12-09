import { InvalidInputError, ResourceNotFoundError } from 'src/shared/domain/domain-error';

export class InvalidOfferSearch extends InvalidInputError {
  readonly code = 'INVALID_OFFER_SEARCH';

  constructor(reason: string) {
    super(`Recherche invalide : ${reason}.`);
  }
}

export class InvalidOfferId extends InvalidInputError {
  readonly code = 'INVALID_OFFER_ID';

  constructor(raw: unknown) {
    super(`Identifiant d'offre invalide (« ${String(raw)} »).`);
  }
}

export class OfferNotFound extends ResourceNotFoundError {
  readonly code = 'OFFER_NOT_FOUND';

  constructor(id: string) {
    super(`Aucune offre ${id} : elle n'a jamais été vue par la collecte.`);
  }
}
