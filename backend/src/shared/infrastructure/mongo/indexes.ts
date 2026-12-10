import { CreateIndexesOptions, Db, IndexSpecification, MongoServerError } from 'mongodb';

/**
 * Index requis par les lectures du backend.
 *
 * Ils complètent ceux du pipeline (pipeline/src/collect/store.py :
 * `status + lastSeenAt`, `payload.romeCode + payload.dateCreation`,
 * `payload.lieuTravail.commune`), qui servent la collecte, sans les dupliquer.
 * Ceux-ci servent les tris et filtres des écrans.
 *
 * createIndex est idempotent tant que la spec ne change pas.
 *
 * Attention : createIndex sur une collection absente la **crée**, avec le
 * compresseur par défaut de WiredTiger (snappy), et ce choix ne se change plus
 * ensuite. Si le backend démarre avant le premier balayage, c'est lui qui crée
 * `offers` : il le fait donc d'abord explicitement en zstd
 * (`ensureCompressedCollections`), comme le pipeline.
 */
interface IndexDefinition {
  collection: string;
  keys: IndexSpecification;
  name: string;
  options?: Omit<CreateIndexesOptions, 'name'>;
  /** Pourquoi cet index existe — à maintenir si une requête change. */
  reason: string;
}

export const REQUIRED_INDEXES: readonly IndexDefinition[] = [
  {
    collection: 'offers',
    keys: { status: 1, 'payload.dateCreation': -1 },
    name: 'status_dateCreation',
    reason: 'liste des offres ouvertes, les plus récentes d’abord',
  },
  {
    collection: 'offers',
    keys: { status: 1, 'normalized.location.regionCode': 1, 'payload.dateCreation': -1 },
    name: 'status_region_dateCreation',
    reason: 'liste et agrégats filtrés par région',
  },
  {
    collection: 'offers',
    keys: { 'payload.dateCreation': -1 },
    name: 'dateCreation',
    reason: 'nouvelles offres de la semaine et courbe des salaires (offres fermées comprises)',
  },
  {
    collection: 'offers',
    keys: { status: 1, closedAt: -1 },
    name: 'status_closedAt',
    reason: 'offres fermées de la semaine',
  },
  {
    collection: 'offers',
    keys: {
      'payload.intitule': 'text',
      'payload.romeLibelle': 'text',
      'payload.appellationlibelle': 'text',
      'payload.entreprise.nom': 'text',
    },
    name: 'offers_text',
    // Racinisation française (« soignante » trouve « soignant ») ; l'intitulé
    // pèse plus qu'un nom d'entreprise dans le score.
    options: {
      default_language: 'french',
      weights: {
        'payload.intitule': 10,
        'payload.romeLibelle': 5,
        'payload.appellationlibelle': 5,
        'payload.entreprise.nom': 2,
      },
    },
    reason: 'recherche plein texte des offres ($text) — une seule par collection',
  },
];

/**
 * Compression des collections d'offres, **copie** de `ZSTD_STORAGE_ENGINE`
 * (pipeline/src/collect/store.py, qui en donne l'origine : mesure de la base
 * de production, 2 à 3 fois moins de disque que snappy). À garder alignées.
 */
export const ZSTD_STORAGE_ENGINE = { wiredTiger: { configString: 'block_compressor=zstd' } } as const;

/** Collections d'offres sur lesquelles le backend crée des index. */
export const COMPRESSED_COLLECTIONS: readonly string[] = ['offers'];

/** Code Mongo d'une collection déjà existante (créée entre-temps par le pipeline). */
const NAMESPACE_EXISTS = 48;

/**
 * Crée en zstd les collections d'offres absentes ; une collection existante
 * est laissée telle quelle (ni recréée ni convertie). Renvoie les noms créés.
 */
export async function ensureCompressedCollections(db: Db): Promise<string[]> {
  const created: string[] = [];
  for (const name of COMPRESSED_COLLECTIONS) {
    const existing = await db.listCollections({ name }, { nameOnly: true }).toArray();
    if (existing.length > 0) continue;
    try {
      await db.createCollection(name, { storageEngine: ZSTD_STORAGE_ENGINE });
      created.push(name);
    } catch (error) {
      if (!(error instanceof MongoServerError && error.code === NAMESPACE_EXISTS)) throw error;
    }
  }
  return created;
}

/**
 * Crée les collections d'offres en zstd si besoin, puis les index manquants.
 * Renvoie les noms des index effectivement créés.
 */
export async function ensureIndexes(db: Db): Promise<string[]> {
  await ensureCompressedCollections(db);
  const created: string[] = [];
  for (const index of REQUIRED_INDEXES) {
    if (await indexExists(db, index.collection, index.name)) continue;
    await db.collection(index.collection).createIndex(index.keys, { ...index.options, name: index.name });
    created.push(`${index.collection}.${index.name}`);
  }
  return created;
}

/** Code Mongo d'une collection inexistante. */
const NAMESPACE_NOT_FOUND = 26;

/**
 * `indexExists` lève `NamespaceNotFound` sur une collection qui n'existe pas
 * encore. Ce n'est pas une erreur : `createIndex` créera la collection avec
 * l'index (les collections d'offres, elles, existent déjà à ce stade).
 */
async function indexExists(db: Db, collection: string, name: string): Promise<boolean> {
  try {
    return await db.collection(collection).indexExists(name);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === NAMESPACE_NOT_FOUND) return false;
    throw error;
  }
}
