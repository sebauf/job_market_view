import { MAX_PAGE } from '../../domain/offer-search';
import { anOfferSummary, FakeOfferReadModel } from '../../testing/fakes';
import { GetOfferQuery } from './get-offer.query';
import { SearchOffersQuery } from './search-offers.query';

describe('SearchOffersQuery', () => {
  it('transmet la recherche validée et calcule le nombre de pages', async () => {
    const offers = new FakeOfferReadModel({ items: [anOfferSummary()], total: 41 });

    const result = await new SearchOffersQuery(offers).execute({ q: 'tri', pageSize: '20' });

    expect(offers.lastSearch?.text).toBe('tri');
    expect(result).toMatchObject({ total: 41, page: 1, pageSize: 20, pageCount: 3 });
  });

  it('plafonne le nombre de pages accessibles', async () => {
    const offers = new FakeOfferReadModel({ items: [], total: 1_000_000 });

    const result = await new SearchOffersQuery(offers).execute({});

    expect(result.pageCount).toBe(MAX_PAGE);
  });
});

describe('GetOfferQuery', () => {
  it('renvoie l’offre trouvée', async () => {
    await expect(new GetOfferQuery(new FakeOfferReadModel()).execute('201ABCD')).resolves.toMatchObject({
      id: '201ABCD',
    });
  });

  it('signale une offre inconnue', async () => {
    await expect(new GetOfferQuery(new FakeOfferReadModel()).execute('999')).rejects.toMatchObject({
      code: 'OFFER_NOT_FOUND',
    });
  });
});
