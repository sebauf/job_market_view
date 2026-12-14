import { FRONTEND_ISSUER, TokenIssuer } from 'src/shared/infrastructure/auth/internal-token';

/** Base dédiée du projet, dans l'instance MongoDB partagée avec item_scrapper (cf. pipeline/src/config.py). */
const DEFAULT_DATABASE = 'job_market';
const DEFAULT_PORT = 3001;

/**
 * Longueur minimale d'un secret de signature : une clé HS256 plus courte que
 * le condensat (256 bits) affaiblit la signature (RFC 7518 §3.2).
 */
const MIN_SECRET_LENGTH = 32;

/**
 * Modèle par défaut de la recherche en langage naturel : Qwen2.5 1.5B
 * (Alibaba, Apache 2.0), quantifié Q4 par Ollama (≈ 1,2 Gio chargé). Un 3B
 * (ministral-3:3b, ≈ 3 Gio) ne tient pas sur le nœud du cluster (15 Gio
 * partagés avec MongoDB et Airflow : constaté en production le 2026-12-14).
 * Un petit modèle invente plus volontiers des filtres : `toSearchCriteria`
 * les confronte à la question. Remplaçable par `LLM_MODEL` sans recompiler.
 */
export const DEFAULT_LLM_MODEL = 'qwen2.5:1.5b';
/**
 * Délai maximal d'une interprétation, en millisecondes. Le premier appel
 * charge le modèle en mémoire (quelques secondes sur SSD) ; au-delà de 30 s,
 * l'utilisateur est déjà reparti, mieux vaut un message d'indisponibilité.
 */
const DEFAULT_LLM_TIMEOUT_MS = 30_000;
const MAX_LLM_TIMEOUT_MS = 120_000;

/** Serveur Ollama de la recherche en langage naturel. */
export interface LlmSettings {
  /** URL de base d'Ollama, sans `/api` (`http://ollama:11434`). */
  url: string;
  model: string;
  timeoutMs: number;
}

interface AppConfigValues {
  mongodbUri: string;
  mongodbDatabase: string;
  port: number;
  corsOrigins: readonly string[];
  authSecret: string;
  llm: LlmSettings | null;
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
  /**
   * Modèle de langage local (Ollama) ; `null` quand `LLM_URL` est absente :
   * la recherche en langage naturel répond alors 503 `ASSISTANT_DISABLED`,
   * le reste de l'API est inchangé. Facultatif à dessein : le LLM est un plus.
   */
  readonly llm: LlmSettings | null;

  private constructor(values: AppConfigValues) {
    this.mongodbUri = values.mongodbUri;
    this.mongodbDatabase = values.mongodbDatabase;
    this.port = values.port;
    this.corsOrigins = Object.freeze([...values.corsOrigins]);
    this.authSecret = values.authSecret;
    this.llm = values.llm === null ? null : Object.freeze({ ...values.llm });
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
    const llm = readLlm(reader);
    reader.assertValid();

    return new AppConfig({ mongodbUri, mongodbDatabase, port, corsOrigins, authSecret, llm });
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

function readLlm(reader: EnvReader): LlmSettings | null {
  const url = reader.text('LLM_URL').replace(/\/+$/, '');
  if (!url) return null;
  if (!/^https?:\/\/[^/\s]+/.test(url)) reader.fail('LLM_URL doit commencer par http:// ou https://.');
  const model = reader.text('LLM_MODEL', DEFAULT_LLM_MODEL) || DEFAULT_LLM_MODEL;
  const rawTimeout = reader.text('LLM_TIMEOUT_MS', String(DEFAULT_LLM_TIMEOUT_MS));
  const timeoutMs = Number(rawTimeout);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > MAX_LLM_TIMEOUT_MS) {
    reader.fail(`LLM_TIMEOUT_MS doit être un entier entre 1000 et ${MAX_LLM_TIMEOUT_MS} (reçu « ${rawTimeout} »).`);
  }
  return { url, model, timeoutMs };
}
