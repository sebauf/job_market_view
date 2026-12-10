import { Db, MongoServerError } from 'mongodb';
import { ensureCompressedCollections, ensureIndexes, REQUIRED_INDEXES, ZSTD_STORAGE_ENGINE } from './indexes';

/**
 * Faux `Db` : liste de collections existantes, `createCollection` et
 * `createIndex` espionnés. Aucun mongod en test : on vérifie ce que le backend
 * demande au serveur, pas l'effet du compresseur.
 */
function fakeDb(existingCollections: string[], createCollectionError?: Error) {
  const calls: string[] = [];
  const createCollection = jest.fn(async (name: string) => {
    calls.push(`createCollection:${name}`);
    if (createCollectionError) throw createCollectionError;
  });
  const createIndex = jest.fn(async (_keys: unknown, options: { name: string }) => {
    calls.push(`createIndex:${options.name}`);
  });
  const db = {
    listCollections: (filter: { name: string }) => ({
      toArray: async () => existingCollections.filter((name) => name === filter.name).map((name) => ({ name })),
    }),
    createCollection,
    collection: () => ({ indexExists: async () => false, createIndex }),
  } as unknown as Db;
  return { db, calls, createCollection };
}

describe('ensureCompressedCollections', () => {
  it('crée offers en zstd sur une base neuve', async () => {
    const { db, createCollection } = fakeDb([]);
    expect(await ensureCompressedCollections(db)).toEqual(['offers']);
    expect(createCollection).toHaveBeenCalledWith('offers', { storageEngine: ZSTD_STORAGE_ENGINE });
    expect(ZSTD_STORAGE_ENGINE).toEqual({ wiredTiger: { configString: 'block_compressor=zstd' } });
  });

  it('laisse telle quelle une collection offers existante', async () => {
    const { db, createCollection } = fakeDb(['offers']);
    expect(await ensureCompressedCollections(db)).toEqual([]);
    expect(createCollection).not.toHaveBeenCalled();
  });

  it('accepte une collection créée entre-temps par le pipeline', async () => {
    const exists = new MongoServerError({ message: 'Collection already exists', code: 48 });
    const { db } = fakeDb([], exists);
    await expect(ensureCompressedCollections(db)).resolves.toEqual([]);
  });

  it('propage toute autre erreur de création', async () => {
    const { db } = fakeDb([], new MongoServerError({ message: 'not authorized', code: 13 }));
    await expect(ensureCompressedCollections(db)).rejects.toThrow('not authorized');
  });
});

describe('ensureIndexes', () => {
  it('crée la collection en zstd avant le premier index', async () => {
    const { db, calls } = fakeDb([]);
    await ensureIndexes(db);
    expect(calls[0]).toBe('createCollection:offers');
    expect(calls.slice(1)).toEqual(REQUIRED_INDEXES.map((index) => `createIndex:${index.name}`));
  });
});
