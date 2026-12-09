/**
 * Objet-valeur : l'utilisateur au nom duquel une requête est faite.
 *
 * L'identifiant est l'**adresse e-mail Google vérifiée**, normalisée en
 * minuscules — pas le `sub` opaque de Google —, comme dans item_scrapper : la
 * liste blanche (`AUTH_ALLOWED_EMAILS` côté frontend) se configure par e-mail,
 * et une même personne a le même identifiant dans les deux applications.
 *
 * Aujourd'hui aucune donnée n'est personnelle (offres et agrégats sont
 * communs) : l'identité sert à refuser les inconnus et à tracer les appels.
 * Elle est déjà portée jusqu'aux contrôleurs (`@CurrentUser()`) pour le jour
 * où il y aura des favoris ou des alertes.
 */
export class UserId {
  static readonly MAX_LENGTH = 254; // RFC 5321

  private constructor(readonly value: string) {}

  /** Lève `InvalidUserId` si la valeur n'a pas la forme d'une adresse e-mail. */
  static create(raw: unknown): UserId {
    if (typeof raw !== 'string') throw new InvalidUserId('identifiant absent');
    const value = raw.trim().toLowerCase();
    if (value.length === 0 || value.length > UserId.MAX_LENGTH) {
      throw new InvalidUserId('identifiant vide ou trop long');
    }
    // Volontairement sommaire : l'adresse a été vérifiée par Google, on ne
    // fait que refuser ce qui ne peut manifestement pas en être une.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      throw new InvalidUserId('identifiant mal formé');
    }
    return new UserId(value);
  }

  equals(other: UserId): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}

/**
 * Pas une `DomainError` : un identifiant invalide ne vient jamais d'une saisie
 * de l'utilisateur, seulement d'un jeton mal construit. Il est traduit en 401
 * par la garde d'authentification, jamais en 400.
 */
export class InvalidUserId extends Error {
  constructor(reason: string) {
    super(`Utilisateur invalide : ${reason}.`);
    this.name = 'InvalidUserId';
  }
}
