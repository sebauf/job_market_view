import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { authAs, closeApp, createTestApp, jsonOf } from 'src/testing/http';
import { OfferReadModel } from '../application/ports/offer.read-model';
import { GetOfferFacetsQuery } from '../application/queries/get-offer-facets.query';
import { GetOfferQuery } from '../application/queries/get-offer.query';
import { InterpretQuestionQuery } from '../application/queries/interpret-question.query';
import { QuestionInterpreter } from '../application/ports/question-interpreter';
import { DisabledQuestionInterpreter } from '../infrastructure/ollama-question-interpreter';
import { CLOCK } from 'src/shared/infrastructure/clock/clock';
import { SearchOffersQuery } from '../application/queries/search-offers.query';
import { FakeOfferReadModel } from '../testing/fakes';
import { OffersController } from './offers.controller';

/**
 * Traverse la vraie chaîne HTTP (garde, validation, filtre d'erreurs), avec un
 * faux read model : ni base ni réseau.
 */
describe('Offers — API', () => {
  let app: NestFastifyApplication;
  let offers: FakeOfferReadModel;
  let interpreter: QuestionInterpreter;

  beforeEach(async () => {
    offers = new FakeOfferReadModel();
    interpreter = {
      model: 'faux-modele',
      interpret: () => Promise.resolve({ keywords: 'serveur', region: 'Bretagne', contract: 'cdd' }),
    };
    app = await createTestApp({
      controllers: [OffersController],
      providers: [
        SearchOffersQuery,
        GetOfferQuery,
        GetOfferFacetsQuery,
        InterpretQuestionQuery,
        { provide: OfferReadModel, useValue: offers },
        { provide: QuestionInterpreter, useFactory: () => interpreter },
        { provide: CLOCK, useValue: () => new Date('2026-12-14T10:00:00Z') },
      ],
    });
  });

  afterEach(() => closeApp(app));

  it('refuse un appel sans jeton', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/offers' });

    expect(response.statusCode).toBe(401);
  });

  it('refuse un jeton signé avec un autre secret', async () => {
    const forged = authAs().authorization.replace(/\.[^.]+$/, '.c2lnbmF0dXJlLWZhdXNzZQ');

    const response = await app.inject({ method: 'GET', url: '/api/v1/offers', headers: { authorization: forged } });

    expect(response.statusCode).toBe(401);
  });

  it('renvoie une page d’offres', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/offers?q=tri&region=28', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ total: number; pageCount: number }>(response)).toMatchObject({ total: 1, pageCount: 1 });
    expect(offers.lastSearch?.regionCode?.value).toBe('28');
  });

  it('traduit un filtre invalide en 400 avec un code stable', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/offers?contract=stage', headers: authAs() });

    expect(response.statusCode).toBe(400);
    expect(jsonOf<{ code: string }>(response).code).toBe('INVALID_CONTRACT_CATEGORY');
  });

  it('refuse un paramètre inconnu', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/offers?sorted=1', headers: authAs() });

    expect(response.statusCode).toBe(400);
  });

  it('renvoie 404 pour une offre inconnue', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/offers/INCONNUE', headers: authAs() });

    expect(response.statusCode).toBe(404);
    expect(jsonOf<{ code: string }>(response).code).toBe('OFFER_NOT_FOUND');
  });

  it('renvoie le détail d’une offre', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/offers/201ABCD', headers: authAs() });

    expect(response.statusCode).toBe(200);
    expect(jsonOf<{ franceTravailUrl: string }>(response).franceTravailUrl).toContain('201ABCD');
  });

  it('renvoie les comptes par choix de filtre, paliers de salaire de l’app compris', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/offers/facets?rome=K23&salaryMin=30000',
      headers: authAs(),
    });

    expect(response.statusCode).toBe(200);
    const body = jsonOf<{ total: number; salaryMin: { steps: { step: number }[] } }>(response);
    expect(body.total).toBe(1);
    expect(body.salaryMin.steps[0].step).toBe(20000);
    expect(offers.lastSearch?.romeCodes.map((code) => code.value)).toEqual(['K23']);
  });

  it('valide les paramètres des comptes comme ceux de la recherche', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/offers/facets?rome=K230', headers: authAs() });

    expect(response.statusCode).toBe(400);
    expect(jsonOf<{ code: string }>(response).code).toBe('INVALID_ROME_CODE');
  });

  describe('GET /offers/interpret', () => {
    it('rend les filtres validés, pas des offres', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/offers/interpret?question=${encodeURIComponent('CDD de serveur en Bretagne')}`,
        headers: authAs(),
      });

      expect(response.statusCode).toBe(200);
      expect(jsonOf(response)).toEqual({
        question: 'CDD de serveur en Bretagne',
        criteria: { q: 'serveur', region: '53', contract: 'cdd', salaryMin: null, salaryMax: null },
        ignored: [],
        model: 'faux-modele',
      });
      expect(offers.lastSearch).toBeNull();
    });

    it('refuse une question vide (400)', async () => {
      const response = await app.inject({ method: 'GET', url: '/api/v1/offers/interpret?question=', headers: authAs() });

      expect(response.statusCode).toBe(400);
      expect(jsonOf<{ code: string }>(response).code).toBe('INVALID_QUESTION');
    });

    it('répond 503 quand le modèle n’est pas configuré', async () => {
      interpreter = new DisabledQuestionInterpreter();
      await closeApp(app);
      app = await createTestApp({
        controllers: [OffersController],
        providers: [
          SearchOffersQuery,
          GetOfferQuery,
          GetOfferFacetsQuery,
          InterpretQuestionQuery,
          { provide: OfferReadModel, useValue: offers },
          { provide: QuestionInterpreter, useValue: interpreter },
          { provide: CLOCK, useValue: () => new Date('2026-12-14T10:00:00Z') },
        ],
      });

      const response = await app.inject({ method: 'GET', url: '/api/v1/offers/interpret?question=x', headers: authAs() });

      expect(response.statusCode).toBe(503);
      expect(jsonOf<{ code: string }>(response).code).toBe('ASSISTANT_DISABLED');
    });

    it('exige une session', async () => {
      const response = await app.inject({ method: 'GET', url: '/api/v1/offers/interpret?question=x' });

      expect(response.statusCode).toBe(401);
    });
  });
});
