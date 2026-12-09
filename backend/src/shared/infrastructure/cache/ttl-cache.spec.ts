import { TtlCache } from './ttl-cache';

describe('TtlCache', () => {
  let now: Date;
  const clock = () => now;

  beforeEach(() => {
    now = new Date('2026-12-09T10:00:00Z');
  });

  it('ne recalcule pas avant expiration', async () => {
    const cache = new TtlCache(60_000, clock);
    const compute = jest.fn().mockResolvedValue(1);

    await cache.get('k', compute);
    now = new Date('2026-12-09T10:00:59Z');
    await cache.get('k', compute);

    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('recalcule après expiration', async () => {
    const cache = new TtlCache(60_000, clock);
    const compute = jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);

    await cache.get('k', compute);
    now = new Date('2026-12-09T10:01:00Z');

    await expect(cache.get('k', compute)).resolves.toBe(2);
  });

  it('partage un calcul en cours entre deux appels simultanés', async () => {
    const cache = new TtlCache(60_000, clock);
    const compute = jest.fn().mockResolvedValue(1);

    await Promise.all([cache.get('k', compute), cache.get('k', compute)]);

    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('oublie un échec : l’appel suivant recalcule', async () => {
    const cache = new TtlCache(60_000, clock);
    const compute = jest.fn().mockRejectedValueOnce(new Error('Mongo')).mockResolvedValueOnce(2);

    await expect(cache.get('k', compute)).rejects.toThrow('Mongo');

    await expect(cache.get('k', compute)).resolves.toBe(2);
  });

  it('évince l’entrée la plus ancienne au-delà de la capacité', async () => {
    const cache = new TtlCache(60_000, clock, 2);
    const compute = jest.fn().mockResolvedValue(1);

    await cache.get('a', compute);
    await cache.get('b', compute);
    await cache.get('c', compute);
    await cache.get('a', compute);

    expect(compute).toHaveBeenCalledTimes(4);
  });
});
