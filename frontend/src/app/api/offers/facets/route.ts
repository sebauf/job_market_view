import type { NextRequest } from 'next/server';
import { ApiError, getOfferFacets } from '@/lib/api';
import { buildOfferQueryString, parseOfferListParams, type RawSearchParams } from '@/lib/search-params';

/**
 * Comptes par choix de filtre pour le script du formulaire des offres
 * (`LiveFacetCounts`), qui les redemande à chaque case cochée.
 *
 * Le navigateur ne parle jamais au backend (Service sans Ingress) : cette
 * route est le relais. Elle est derrière le middleware comme toute page (la
 * session est exigée), puis appelle le backend avec le jeton interne de
 * l'utilisateur, comme un Server Component. Les paramètres passent par la
 * même lecture indulgente que l'URL de `/offers` : une valeur aberrante est
 * ignorée, pas renvoyée au backend.
 */
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest): Promise<Response> {
  const raw: RawSearchParams = {};
  for (const key of new Set(request.nextUrl.searchParams.keys())) {
    raw[key] = request.nextUrl.searchParams.getAll(key);
  }
  const { page: _page, ...criteria } = parseOfferListParams(raw);
  try {
    return Response.json(await getOfferFacets(buildOfferQueryString(criteria)));
  } catch (error) {
    if (error instanceof ApiError) return Response.json({ code: error.code }, { status: error.status });
    throw error;
  }
}
