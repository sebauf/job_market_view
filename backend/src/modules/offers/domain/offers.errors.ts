import { InvalidInputError, ResourceNotFoundError, UnavailableError } from 'src/shared/domain/domain-error';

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

export class InvalidQuestion extends InvalidInputError {
  readonly code = 'INVALID_QUESTION';

  constructor(reason: string) {
    super(`Question invalide : ${reason}.`);
  }
}

/** Le modèle de langage n'est pas configuré (`LLM_URL` absente) : la recherche classique reste disponible. */
export class AssistantDisabled extends UnavailableError {
  readonly code = 'ASSISTANT_DISABLED';

  constructor() {
    super("La recherche en langage naturel n'est pas activée sur ce serveur (LLM_URL absente).");
  }
}

/** Le modèle n'a pas répondu, ou pas à temps, ou pas en JSON. */
export class AssistantUnavailable extends UnavailableError {
  readonly code = 'ASSISTANT_UNAVAILABLE';

  constructor(reason: string) {
    super(`Le modèle de langage n'a pas pu interpréter la question : ${reason}.`);
  }
}
