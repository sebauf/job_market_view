import type { NextRequest } from 'next/server';
import { ApiError, interpretQuestion } from '@/lib/api';
import { buildOfferQueryString, MAX_QUESTION_LENGTH } from '@/lib/search-params';

/**
 * Recherche en langage naturel : le formulaire « Demander » de `/offers`
 * arrive ici (GET, sans JavaScript), le backend traduit la question en
 * filtres, puis on **redirige vers la liste filtrée**. L'utilisateur voit
 * donc des filtres ordinaires, qu'il peut corriger ; la question revient dans
 * `asked` pour le bandeau. En cas d'échec, même retour avec `askError` (code
 * stable du backend) : la page explique et la recherche classique reste là.
 *
 * Gardée par le middleware comme toute page. Redirection 303 à `Location`
 * relative : correcte derrière l'Ingress quel que soit le nom d'hôte interne.
 */
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<Response> {
  const question = (request.nextUrl.searchParams.get('question') ?? '').trim().slice(0, MAX_QUESTION_LENGTH);
  if (question === '') return seeOther('/offers');

  const back = new URLSearchParams({ asked: question });
  try {
    const { criteria } = await interpretQuestion(question);
    const filters = buildOfferQueryString(criteria);
    return seeOther(`/offers${filters}${filters ? '&' : '?'}${back.toString()}`);
  } catch (error) {
    // `redirect('/login')` du client d'API (session expirée) doit passer tel quel.
    if (!(error instanceof ApiError)) throw error;
    back.set('askError', error.code ?? 'ASSISTANT_UNAVAILABLE');
    return seeOther(`/offers?${back.toString()}`);
  }
}

function seeOther(location: string): Response {
  return new Response(null, { status: 303, headers: { location } });
}
