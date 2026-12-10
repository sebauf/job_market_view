import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authMock } from '@/testing/auth-mock';
import { RedirectSignal } from '@/testing/navigation-mock';
import { ApiError, getDailyHistory, getDepartements, getOffer, getOverview, getTopJobs, searchOffers } from './api';

/** `BACKEND_URL` et `BACKEND_AUTH_SECRET` sont figés par vitest.config.ts. */
const API = 'http://backend.test/api/v1';

function mockFetch(status: number, body?: unknown) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status < 400,
    status,
    json: () => (body === undefined ? Promise.reject(new Error('pas de corps')) : Promise.resolve(body)),
  } as unknown as Response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('client de l’API', () => {
  it('appelle les indicateurs sans paramètre vide', async () => {
    const fetchMock = mockFetch(200, { openOffers: 1 });

    await getOverview({ rome: 'K2304', region: null });

    expect(fetchMock).toHaveBeenCalledWith(`${API}/market/overview?rome=K2304`, expect.anything());
  });

  it('transmet la région et la limite des métiers', async () => {
    const fetchMock = mockFetch(200, { jobs: [] });

    await getTopJobs({ region: '84', limit: 10 });

    expect(fetchMock.mock.calls[0][0]).toBe(`${API}/market/jobs?region=84&limit=10`);
  });

  it('appelle la photographie quotidienne avec métier, département et profondeur', async () => {
    const fetchMock = mockFetch(200, { points: [] });

    await getDailyHistory({ rome: 'K2304', departement: '69', days: 30 });
    await getDepartements({ rome: null });

    expect(fetchMock.mock.calls[0][0]).toBe(`${API}/market/daily/history?rome=K2304&departement=69&days=30`);
    expect(fetchMock.mock.calls[1][0]).toBe(`${API}/market/daily/departements`);
  });

  it('signe chaque appel au nom de l’utilisateur connecté, avec le secret partagé', async () => {
    const fetchMock = mockFetch(200, { items: [] });

    await searchOffers('?q=boulanger');

    const header: string = fetchMock.mock.calls[0][1].headers.authorization;
    const [h, p, s] = header.replace('Bearer ', '').split('.');
    const expected = createHmac('sha256', process.env.BACKEND_AUTH_SECRET!).update(`${h}.${p}`).digest('base64url');
    expect(s).toBe(expected);
    expect(JSON.parse(Buffer.from(p, 'base64url').toString())).toMatchObject({
      sub: 'alice@example.com',
      iss: 'job-market-frontend',
      aud: 'job-market-backend',
    });
  });

  it('renvoie vers la connexion sans session, sans appeler le backend', async () => {
    const fetchMock = mockFetch(200, {});
    authMock.auth.mockResolvedValueOnce(null);

    await expect(getOverview()).rejects.toEqual(new RedirectSignal('/login'));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('traduit une offre inconnue en null', async () => {
    mockFetch(404, { code: 'OFFER_NOT_FOUND', message: 'Aucune offre' });

    await expect(getOffer('INCONNUE')).resolves.toBeNull();
  });

  it('fait remonter les autres erreurs avec leur code', async () => {
    mockFetch(500, { code: 'BOOM', message: 'panne' });

    await expect(getOffer('201ABCD')).rejects.toMatchObject(new ApiError(500, 'BOOM', 'panne'));
  });

  it('garde le statut quand le corps d’erreur n’est pas du JSON', async () => {
    mockFetch(502);

    await expect(getOverview()).rejects.toMatchObject({ status: 502, code: null });
  });
});
