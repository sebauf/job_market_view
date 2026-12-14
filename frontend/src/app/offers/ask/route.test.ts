import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { GET } from './route';

const interpretQuestion = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), interpretQuestion }));

function ask(question: string): Promise<Response> {
  return GET(new NextRequest(`http://app.test/offers/ask?question=${encodeURIComponent(question)}`));
}

afterEach(() => interpretQuestion.mockReset());

describe('GET /offers/ask', () => {
  it('redirige vers la liste filtrée, question gardée pour le bandeau', async () => {
    interpretQuestion.mockResolvedValue({
      question: 'CDI dev à Lyon',
      criteria: { q: 'développeur', region: '84', contract: 'cdi', salaryMin: 45000, salaryMax: null },
      ignored: [],
      model: 'ministral-3:3b',
    });

    const response = await ask('  CDI dev à Lyon ');

    expect(interpretQuestion).toHaveBeenCalledWith('CDI dev à Lyon');
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(
      '/offers?q=d%C3%A9veloppeur&region=84&contract=cdi&salaryMin=45000&asked=CDI+dev+%C3%A0+Lyon',
    );
  });

  it('garde la question seule quand le modèle ne trouve aucun filtre', async () => {
    interpretQuestion.mockResolvedValue({
      question: 'bonjour',
      criteria: { q: null, region: null, contract: null, salaryMin: null, salaryMax: null },
      ignored: [],
      model: 'm',
    });

    expect((await ask('bonjour')).headers.get('location')).toBe('/offers?asked=bonjour');
  });

  it('revient sur la liste avec le code d’erreur quand le modèle est indisponible', async () => {
    interpretQuestion.mockRejectedValue(new ApiError(503, 'ASSISTANT_DISABLED', 'éteint'));

    const response = await ask('serveur');

    expect(response.headers.get('location')).toBe('/offers?asked=serveur&askError=ASSISTANT_DISABLED');
  });

  it('n’appelle pas le backend pour une question vide', async () => {
    const response = await ask('   ');

    expect(interpretQuestion).not.toHaveBeenCalled();
    expect(response.headers.get('location')).toBe('/offers');
  });

  it('laisse passer une erreur qui n’est pas de l’API (redirection vers la connexion)', async () => {
    interpretQuestion.mockRejectedValue(new Error('NEXT_REDIRECT /login'));

    await expect(ask('serveur')).rejects.toThrow('NEXT_REDIRECT');
  });
});
