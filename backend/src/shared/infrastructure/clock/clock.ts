/**
 * L'horloge est un paramètre (convention du dépôt) : les requêtes qui
 * calculent « les 7 derniers jours » la reçoivent par injection, et les tests
 * la figent.
 */
export const CLOCK = Symbol('CLOCK');

export type Clock = () => Date;

export const systemClock: Clock = () => new Date();
