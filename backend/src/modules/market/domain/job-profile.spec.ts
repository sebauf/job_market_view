import { daysBetween, foldLabel, MIN_PROFILE_SAMPLE, shareOf, shiftDay, trendPoints } from './job-profile';
import { jobProfile } from '../testing/fakes';

describe('Profil des offres — règles', () => {
  it('ne publie aucune part sous le seuil d’offres ouvertes', () => {
    expect(shareOf(10, MIN_PROFILE_SAMPLE - 1)).toBeNull();
    expect(shareOf(15, MIN_PROFILE_SAMPLE)).toBe(0.5);
  });

  it('compte les jours et décale une date', () => {
    expect(daysBetween('2026-09-12', '2026-12-11')).toBe(90);
    expect(shiftDay('2026-12-11', -90)).toBe('2026-09-12');
  });

  it('plie les libellés comme le pipeline', () => {
    expect(foldLabel('  Développer — une Application ! ')).toBe('developper une application');
  });

  it('mesure la tendance en points, un élément absent comptant pour zéro', () => {
    const current = jobProfile();
    const previous = jobProfile({
      date: '2026-09-12',
      openOffers: 100,
      items: { ...jobProfile().items, skills: [{ key: '1', label: 'Concevoir une application web', offers: 40, required: 0 }] },
    });
    expect(trendPoints('1', 'skills', current, previous)).toBeCloseTo(10);
    expect(trendPoints('2', 'skills', current, previous)).toBeCloseTo(25);
  });

  it('ne publie pas de tendance sans recul suffisant ou sous le seuil', () => {
    const current = jobProfile();
    expect(trendPoints('1', 'skills', current, null)).toBeNull();
    expect(trendPoints('1', 'skills', current, jobProfile({ date: '2026-12-01' }))).toBeNull();
    expect(trendPoints('1', 'skills', current, jobProfile({ date: '2026-09-12', openOffers: 5 }))).toBeNull();
  });
});
