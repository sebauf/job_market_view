import { MarketScope } from '../domain/market-scope';
import {
  monthlySalariesPipeline,
  openOffersByRomePipeline,
  openStockPipeline,
  salarySampleOf,
  scopeMatch,
  topJobsPipeline,
} from './market.stages';

describe('briques des agrégations du marché', () => {
  it('filtre le périmètre sur les champs écrits par le pipeline', () => {
    expect(scopeMatch(MarketScope.all())).toEqual({});
    expect(scopeMatch(MarketScope.create({ rome: 'K2304', region: '84' }))).toEqual({
      'payload.romeCode': 'K2304',
      'normalized.location.regionCode': '84',
    });
  });

  it('ne compte que les offres ouvertes dans le stock', () => {
    expect(openStockPipeline(MarketScope.all())[0]).toEqual({ $match: { status: 'open' } });
  });

  it('lit le salaire exploitable retenu par le pipeline, sans réappliquer ses règles', () => {
    const serialized = JSON.stringify(openStockPipeline(MarketScope.all()));

    expect(serialized).toContain('$normalized.comparableSalary.mid');
    expect(serialized).not.toContain('flags');
  });

  it('compare les dates de création en chaînes ISO', () => {
    const pipeline = topJobsPipeline(MarketScope.all(), new Date('2026-12-02T12:00:00Z'), 5);

    expect(JSON.stringify(pipeline)).toContain('"2026-12-02T12:00:00.000Z"');
    expect(pipeline.at(-1)).toEqual({ $limit: 5 });
  });

  it('part du premier jour du plus ancien mois', () => {
    expect(monthlySalariesPipeline(MarketScope.all(), '2026-01')[0]).toEqual({
      $match: { 'payload.dateCreation': { $gte: '2026-01-01' } },
    });
  });

  it('lit un échantillon absent comme vide', () => {
    expect(salarySampleOf({})).toEqual({ median: null, sampleSize: 0 });
    expect(salarySampleOf({ salaryMedian: 25_000, salarySampleSize: 31 })).toEqual({ median: 25_000, sampleSize: 31 });
  });
});

describe('openOffersByRomePipeline', () => {
  it('compte les offres ouvertes qui ont un code ROME, par code', () => {
    expect(openOffersByRomePipeline()).toEqual([
      { $match: { status: 'open', 'payload.romeCode': { $type: 'string' } } },
      { $group: { _id: '$payload.romeCode', romeLabel: { $max: '$payload.romeLibelle' }, openOffers: { $sum: 1 } } },
    ]);
  });
});
