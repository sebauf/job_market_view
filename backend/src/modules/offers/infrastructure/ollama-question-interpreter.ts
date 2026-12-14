import { Logger } from '@nestjs/common';
import type { LlmSettings } from 'src/config/app-config';
import { QuestionInterpreter } from '../application/ports/question-interpreter';
import { INTERPRETATION_INSTRUCTIONS, INTERPRETATION_SCHEMA } from '../domain/natural-search';
import { AssistantDisabled, AssistantUnavailable } from '../domain/offers.errors';

/**
 * Durée pendant laquelle Ollama garde le modèle chargé après un appel. Le
 * recharger depuis le SSD coûte quelques secondes ; 30 minutes couvrent une
 * séance de recherche sans immobiliser ~1,2 Gio de RAM toute la journée.
 */
const KEEP_ALIVE = '30m';
/**
 * Fenêtre de contexte, en tokens : consigne (~450) + question (≤ 100) +
 * réponse (≤ 80) tiennent largement. Plus petite = moins de RAM pour le
 * cache KV et un chargement plus rapide.
 */
const CONTEXT_TOKENS = 2048;
/** Plafond de la réponse, en tokens : le JSON attendu en fait une soixantaine. */
const MAX_ANSWER_TOKENS = 160;

/** Partie de la réponse de `POST /api/chat` (non diffusée) que l'on lit. */
interface OllamaChatResponse {
  message?: { content?: unknown };
  prompt_eval_count?: number;
  eval_count?: number;
  total_duration?: number;
}

/**
 * Adaptateur Ollama (`POST /api/chat`, sortie structurée par schéma JSON,
 * température 0 pour qu'une même question donne les mêmes filtres).
 * `fetch` est un paramètre : les tests n'ouvrent aucune connexion.
 *
 * Journalise durée et nombre de tokens, jamais la question : c'est la mesure
 * qui dira si le mini-PC suffit.
 */
export class OllamaQuestionInterpreter extends QuestionInterpreter {
  private readonly logger = new Logger(OllamaQuestionInterpreter.name);

  constructor(
    private readonly settings: LlmSettings,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    super();
  }

  get model(): string {
    return this.settings.model;
  }

  async interpret(question: string): Promise<unknown> {
    const response = await this.post(question);
    if (!response.ok) throw new AssistantUnavailable(`Ollama a répondu ${response.status}`);
    const body = (await response.json().catch(() => null)) as OllamaChatResponse | null;
    const content = body?.message?.content;
    if (typeof content !== 'string') throw new AssistantUnavailable('réponse sans message');
    this.logger.log(
      `interprétation par ${this.settings.model} en ${Math.round((body?.total_duration ?? 0) / 1e6)} ms ` +
        `(${body?.prompt_eval_count ?? '?'} tokens lus, ${body?.eval_count ?? '?'} écrits)`,
    );
    try {
      return JSON.parse(content) as unknown;
    } catch {
      throw new AssistantUnavailable('réponse qui n’est pas du JSON');
    }
  }

  private async post(question: string): Promise<Response> {
    try {
      return await this.fetchFn(`${this.settings.url}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: this.settings.model,
          messages: [
            { role: 'system', content: INTERPRETATION_INSTRUCTIONS },
            { role: 'user', content: question },
          ],
          format: INTERPRETATION_SCHEMA,
          stream: false,
          keep_alive: KEEP_ALIVE,
          options: { temperature: 0, num_ctx: CONTEXT_TOKENS, num_predict: MAX_ANSWER_TOKENS },
        }),
        signal: AbortSignal.timeout(this.settings.timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new AssistantUnavailable(
        timedOut ? `pas de réponse en ${this.settings.timeoutMs / 1000} s` : 'Ollama injoignable',
      );
    }
  }
}

/** Sans `LLM_URL` : la fonctionnalité est éteinte, le reste de l'API marche. */
export class DisabledQuestionInterpreter extends QuestionInterpreter {
  readonly model = null;

  interpret(): Promise<unknown> {
    return Promise.reject(new AssistantDisabled());
  }
}
