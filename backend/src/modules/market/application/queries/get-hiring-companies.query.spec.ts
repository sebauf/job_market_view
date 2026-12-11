import { defaultMarketData, FakeMarketReadModel, hiringCompaniesCouple } from '../../testing/fakes';
import { GetHiringCompaniesQuery } from './get-hiring-companies.query';

describe('GetHiringCompaniesQuery', () => {
  it('trie les départements par entreprises et additionne seulement les entreprises', async () => {
    const data = defaultMarketData();
    data.hiringCompanies.push(hiringCompaniesCouple({ departementCode: '13', companies: 130, fetchedOn: '2026-12-11' }));

    const view = await new GetHiringCompaniesQuery(new FakeMarketReadModel(data)).execute({ rome: 'm1805' });

    expect(view.departements.map((couple) => couple.departementCode)).toEqual(['75', '13', '69']);
    expect(view).toMatchObject({ romeCode: 'M1805', minOpenOffers: 30, fetchedOn: '2026-12-11', totalCompanies: 680 });
  });

  it('rend une vue vide sans relevé', async () => {
    const view = await new GetHiringCompaniesQuery(new FakeMarketReadModel()).execute({ rome: 'D1102' });

    expect(view).toEqual({ romeCode: 'D1102', minOpenOffers: 30, fetchedOn: null, totalCompanies: 0, departements: [] });
  });
});
