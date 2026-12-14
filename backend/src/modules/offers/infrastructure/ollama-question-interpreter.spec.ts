import { Logger } from '@nestjs/common';
import { INTERPRETATION_SCHEMA } from '../domain/natural-search';
import { DisabledQuestionInterpreter, OllamaQuestionInterpreter } from './ollama-question-interpreter';

const SETTINGS = { url: 'http://ollama:11434', model: 'ministral-3:3b', timeoutMs: 5_000 };

function answering(body: unknown, status = 200): jest.Mock {
  return jest.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

describe('OllamaQuestionInterpreter', () => {
  beforeEach(() => jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('envoie la question avec le schéma imposé, à température 0, sans diffusion', async () => {
    const fetchFn = answering({ message: { content: '{"keywords":"serveur"}' } });

    await new OllamaQuestionInterpreter(SETTINGS, fetchFn).interpret('serveur à Brest');

    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(url).toBe('http://ollama:11434/api/chat');
    expect(body).toMatchObject({
      model: 'ministral-3:3b',
      stream: false,
      format: INTERPRETATION_SCHEMA,
      options: { temperature: 0 },
    });
    expect(body.messages).toEqual([expect.objectContaining({ role: 'system' }), { role: 'user', content: 'serveur à Brest' }]);
  });

  it('rend le JSON écrit par le modèle, sans le valider (rôle du domaine)', async () => {
    const fetchFn = answering({ message: { content: '{"region":"Atlantide"}' }, eval_count: 12 });

    await expect(new OllamaQuestionInterpreter(SETTINGS, fetchFn).interpret('x')).resolves.toEqual({
      region: 'Atlantide',
    });
  });

  it.each([
    ['un statut d’erreur', answering({ error: 'model not found' }, 404), /404/],
    ['une réponse sans message', answering({ done: true }), /sans message/],
    ['un texte qui n’est pas du JSON', answering({ message: { content: 'Bonjour !' } }), /JSON/],
    ['un serveur injoignable', jest.fn().mockRejectedValue(new TypeError('fetch failed')), /injoignable/],
    [
      'un délai dépassé',
      jest.fn().mockRejectedValue(Object.assign(new Error('timeout'), { name: 'TimeoutError' })),
      /5 s/,
    ],
  ])('signale %s comme une indisponibilité', async (_label, fetchFn, message) => {
    await expect(new OllamaQuestionInterpreter(SETTINGS, fetchFn).interpret('x')).rejects.toMatchObject({
      code: 'ASSISTANT_UNAVAILABLE',
      message: expect.stringMatching(message) as unknown,
    });
  });
});

describe('DisabledQuestionInterpreter', () => {
  it('répond que la fonctionnalité est éteinte', async () => {
    await expect(new DisabledQuestionInterpreter().interpret()).rejects.toMatchObject({ code: 'ASSISTANT_DISABLED' });
  });
});
