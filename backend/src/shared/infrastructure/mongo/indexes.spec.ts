import { Db, MongoServerError } from 'mongodb';
import {
  ensureCompressedCollections,
  ensureIndexes,
  OBSOLETE_INDEXES,
  REQUIRED_INDEXES,
  ZSTD_STORAGE_ENGINE,
} from './indexes';

/**
 * Faux `Db` : liste de collections existantes, `createCollection` et
 * `createIndex` espionnés. Aucun mongod en test : on vérifie ce que le backend
 * demande au serveur, pas l'effet du compresseur.
 */
function fakeDb(existingCollections: string[], createCollectionError?: Error, existingIndexes: string[] = []) {
  const calls: string[] = [];
  const createCollection = jest.fn(async (name: string) => {
    calls.push(`createCollection:${name}`);
    if (createCollectionError) throw createCollectionError;
  });
  const createIndex = jest.fn(async (_keys: unknown, options: { name: string }) => {
    calls.push(`createIndex:${options.name}`);
  });
  const dropIndex = jest.fn(async (name: string) => {
    calls.push(`dropIndex:${name}`);
  });
  const db = {
    listCollections: (filter: { name: string }) => ({
      toArray: async () => existingCollections.filter((name) => name === filter.name).map((name) => ({ name })),
    }),
    createCollection,
    collection: () => ({ indexExists: async (name: string) => existingIndexes.includes(name), createIndex, dropIndex }),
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

  it('supprime les index remplacés après avoir créé leurs remplaçants', async () => {
    const obsolete = OBSOLETE_INDEXES.map((index) => index.name);
    const { db, calls } = fakeDb(['offers'], undefined, obsolete);
    await ensureIndexes(db);
    const drops = calls.filter((call) => call.startsWith('dropIndex:'));
    expect(drops).toEqual(obsolete.map((name) => `dropIndex:${name}`));
    for (const index of OBSOLETE_INDEXES) {
      expect(calls.indexOf(`createIndex:${index.replacedBy}`)).toBeLessThan(calls.indexOf(`dropIndex:${index.name}`));
    }
  });

  it('ne supprime rien quand les anciens index sont déjà partis', async () => {
    const { db, calls } = fakeDb(['offers']);
    await ensureIndexes(db);
    expect(calls.some((call) => call.startsWith('dropIndex:'))).toBe(false);
  });

  it('ne recrée pas un index requis sous un nom remplacé', () => {
    const required = new Set(REQUIRED_INDEXES.map((index) => index.name));
    for (const index of OBSOLETE_INDEXES) {
      expect(required.has(index.name)).toBe(false);
      expect(required.has(index.replacedBy)).toBe(true);
    }
  });
});
