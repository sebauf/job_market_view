import { MIN_PROFILE_SAMPLE, VISIBLE_ITEMS } from '../../domain/job-profile';
import { defaultMarketData, FakeMarketReadModel, jobProfile } from '../../testing/fakes';
import { buildJobProfileView, GetJobProfileQuery } from './get-job-profile.query';

describe('GetJobProfileQuery', () => {
  it('rend les parts par genre et rapproche les compétences de la fiche ROME', async () => {
    const view = await new GetJobProfileQuery(new FakeMarketReadModel()).execute({ rome: 'm1805' });

    expect(view).toMatchObject({ romeCode: 'M1805', date: '2026-12-11', openOffers: 200, belowSample: false, previousDate: null });
    const skills = view.kinds.find((kind) => kind.kind === 'skills')!;
    expect(skills).toMatchObject({ label: 'Compétences', filledShare: 0.75 });
    expect(skills.items[0]).toEqual({
      label: 'Concevoir une application web',
      share: 0.5,
      requiredShare: 0.3,
      trendPoints: null,
      inReferential: true,
    });
    expect(skills.items[1].inReferential).toBe(false);
    expect(view.kinds.find((kind) => kind.kind === 'languages')!.items[0].inReferential).toBeNull();
    expect(view.referentialNotCited).toEqual(['Anglais technique']);
  });

  it('compare à la photographie d’il y a 90 jours et liste les éléments en hausse', async () => {
    const data = defaultMarketData();
    data.jobProfiles.push(
      jobProfile({ date: '2026-09-01', openOffers: 100, items: { ...jobProfile().items, skills: [] } }),
      jobProfile({ date: '2026-10-01', openOffers: 100 }),
    );
    const view = await new GetJobProfileQuery(new FakeMarketReadModel(data)).execute({ rome: 'M1805' });

    expect(view.previousDate).toBe('2026-09-01');
    expect(view.rising.map((item) => [item.label, Math.round(item.trendPoints)])).toEqual([
      ['Concevoir une application web', 50],
      ['Rédiger des tests', 25],
    ]);
  });

  it('ne publie rien sous le seuil d’offres ouvertes', () => {
    const view = buildJobProfileView(jobProfile({ openOffers: MIN_PROFILE_SAMPLE - 1 }), null, ['Anglais technique']);
    expect(view).toMatchObject({ belowSample: true, kinds: [], rising: [], referentialNotCited: [] });
  });

  it('tronque chaque genre aux éléments affichés', () => {
    const many = Array.from({ length: VISIBLE_ITEMS + 5 }, (_, i) => ({ key: String(i), label: `C${i}`, offers: 50 - i, required: 0 }));
    const view = buildJobProfileView(jobProfile({ items: { ...jobProfile().items, skills: many } }), null, null);
    expect(view.kinds[0].items).toHaveLength(VISIBLE_ITEMS);
    expect(view.kinds[0].items[0].inReferential).toBeNull();
  });

  it('rend une vue vide tant que le pipeline n’a rien écrit', async () => {
    const view = await new GetJobProfileQuery(new FakeMarketReadModel()).execute({ rome: 'K2304' });
    expect(view).toMatchObject({ date: null, belowSample: true, kinds: [] });
  });

});
