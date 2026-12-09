import { FRONTEND_ISSUER, TokenIssuer } from 'src/shared/infrastructure/auth/internal-token';

/** Base dédiée du projet, dans l'instance MongoDB partagée avec item_scrapper (cf. pipeline/src/config.py). */
const DEFAULT_DATABASE = 'job_market';
const DEFAULT_PORT = 3001;

/**
 * Longueur minimale d'un secret de signature : une clé HS256 plus courte que
 * le condensat (256 bits) affaiblit la signature (RFC 7518 §3.2).
 */
const MIN_SECRET_LENGTH = 32;

interface AppConfigValues {
  mongodbUri: string;
  mongodbDatabase: string;
  port: number;
  corsOrigins: readonly string[];
  authSecret: string;
}

/**
 * Configuration applicative, validée une fois au démarrage.
 *
 * Si une variable d'environnement est absente ou invalide, le processus refuse
 * de démarrer avec un message explicite, plutôt que de planter plus tard sur
 * un `undefined` au premier appel HTTP. Toutes les erreurs sont rapportées en
 * une fois.
 */
export class AppConfig {
  readonly mongodbUri: string;
  readonly mongodbDatabase: string;
  readonly port: number;
  readonly corsOrigins: readonly string[];
  /**
   * Secret HMAC du frontend : il signe le jeton interne qui porte l'identité
   * de l'utilisateur (cf. shared/infrastructure/auth/internal-token.ts).
   */
  readonly authSecret: string;

  private constructor(values: AppConfigValues) {
    this.mongodbUri = values.mongodbUri;
    this.mongodbDatabase = values.mongodbDatabase;
    this.port = values.port;
    this.corsOrigins = Object.freeze([...values.corsOrigins]);
    this.authSecret = values.authSecret;
  }

  /** Émetteurs de jetons acceptés : le frontend seul. */
  get tokenIssuers(): TokenIssuer[] {
    return [{ issuer: FRONTEND_ISSUER, secret: this.authSecret }];
  }

  static fromEnv(env: NodeJS.ProcessEnv): AppConfig {
    // L'ordre des lectures est celui des messages d'erreur.
    const reader = new EnvReader(env);
    const mongodbUri = readMongodbUri(reader);
    const mongodbDatabase = readDatabase(reader);
    const port = readPort(reader);
    const corsOrigins = reader.list('CORS_ORIGINS');
    const authSecret = readAuthSecret(reader);
    reader.assertValid();

    return new AppConfig({ mongodbUri, mongodbDatabase, port, corsOrigins, authSecret });
  }
}

/** Lit l'environnement et note les erreurs, pour les rapporter toutes ensemble. */
class EnvReader {
  private readonly errors: string[] = [];

  constructor(private readonly env: NodeJS.ProcessEnv) {}

  text(name: string, fallback = ''): string {
    return (this.env[name] ?? fallback).trim();
  }

  list(name: string): string[] {
    return this.text(name)
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  fail(message: string): void {
    this.errors.push(message);
  }

  assertValid(): void {
    if (this.errors.length === 0) return;
    throw new Error(`Configuration invalide :\n  - ${this.errors.join('\n  - ')}`);
  }
}

function readMongodbUri(reader: EnvReader): string {
  const uri = reader.text('MONGODB_URI');
  if (!uri) {
    reader.fail('MONGODB_URI est requise.');
  } else if (!/^mongodb(\+srv)?:\/\//.test(uri)) {
    reader.fail('MONGODB_URI doit commencer par mongodb:// ou mongodb+srv://.');
  }
  return uri;
}

function readDatabase(reader: EnvReader): string {
  const database = reader.text('MONGODB_DATABASE', DEFAULT_DATABASE);
  if (!database) reader.fail('MONGODB_DATABASE ne peut pas être vide.');
  return database;
}

function readPort(reader: EnvReader): number {
  const raw = reader.text('PORT', String(DEFAULT_PORT));
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    reader.fail(`PORT doit être un entier entre 1 et 65535 (reçu « ${raw} »).`);
  }
  return port;
}

/**
 * Pas de mode « sans authentification » : sans secret, n'importe quel Pod du
 * cluster pourrait interroger l'API.
 */
function readAuthSecret(reader: EnvReader): string {
  const secret = reader.text('BACKEND_AUTH_SECRET');
  if (secret.length < MIN_SECRET_LENGTH) {
    reader.fail(
      `BACKEND_AUTH_SECRET est requise et doit faire au moins ${MIN_SECRET_LENGTH} caractères (openssl rand -hex 32).`,
    );
  }
  return secret;
}
