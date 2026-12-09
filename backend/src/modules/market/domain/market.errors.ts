import { InvalidInputError } from 'src/shared/domain/domain-error';

export class InvalidMarketParameter extends InvalidInputError {
  readonly code = 'INVALID_MARKET_PARAMETER';

  constructor(reason: string) {
    super(`Paramètre invalide : ${reason}.`);
  }
}
