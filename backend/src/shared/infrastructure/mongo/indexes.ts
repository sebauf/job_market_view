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
  // Liste des offres : tri `payload.dateCreation` décroissant puis `_id`
  // (départage stable des pages). Le tri n'est lu dans l'index que si **toutes**
  // ses clés y figurent, dans cet ordre, après les égalités du filtre : sans
  // `_id`, MongoDB triait en mémoire tout le stock ouvert à chaque page.
  {
    collection: 'offers',
    keys: { status: 1, 'payload.dateCreation': -1, _id: 1 },
    name: 'status_dateCreation_id',
    reason: 'liste des offres ouvertes, les plus récentes d’abord, sans tri en mémoire',
  },
  {
    collection: 'offers',
    keys: { status: 1, 'normalized.location.regionCode': 1, 'payload.dateCreation': -1, _id: 1 },
    name: 'status_region_dateCreation_id',
    reason: 'liste filtrée par région ; périmètre régional des agrégats',
  },
  {
    collection: 'offers',
    keys: { status: 1, 'payload.romeCode': 1, 'payload.dateCreation': -1, _id: 1 },
    name: 'status_rome_dateCreation_id',
    reason: 'liste filtrée par métier, domaine ou grand domaine (égalité ou préfixe)',
  },
  {
    collection: 'offers',
    keys: { status: 1, 'normalized.contract.category': 1, 'payload.dateCreation': -1, _id: 1 },
    name: 'status_contract_dateCreation_id',
    reason: 'liste filtrée par type de contrat',
  },
  // Index « couvrant » : il contient tous les champs que lisent l'arbre des
  // métiers et les comptes par choix de filtre. MongoDB répond alors depuis
  // l'index seul (plan PROJECTION_COVERED), sans ouvrir les documents, qui
  // pèsent plusieurs Ko (payload brut, compressé). Aucun champ tableau : un
  // index multiclé ne peut jamais couvrir une lecture : c'est pourquoi le
  // salaire y figure par le champ plat `comparableSalary` du pipeline, et non
  // par les drapeaux (`normalized.salary.flags`, un tableau).
  // `source` en dernier : les comptes par source et le filtre par source
  // restent couverts, et les lectures qui ne filtrent pas sur la source
  // gardent les mêmes bornes sur les champs précédents.
  {
    collection: 'offers',
    keys: {
      status: 1,
      'payload.romeCode': 1,
      'normalized.location.regionCode': 1,
      'normalized.contract.category': 1,
      'normalized.comparableSalary.min': 1,
      'normalized.comparableSalary.max': 1,
      'payload.romeLibelle': 1,
      source: 1,
    },
    name: 'offer_facets_source',
    reason: 'arbre des métiers et comptes des filtres (source comprise) lus dans l’index seul',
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
 * Index remplacés par une version plus complète de `REQUIRED_INDEXES`,
 * supprimés au démarrage **après** la création de leur remplaçant (la liste
 * n'est jamais sans index pendant l'échange). Leur préfixe est couvert par
 * le remplaçant : les garder ne ferait que ralentir les écritures.
 */
export const OBSOLETE_INDEXES: readonly { collection: string; name: string; replacedBy: string }[] = [
  { collection: 'offers', name: 'status_dateCreation', replacedBy: 'status_dateCreation_id' },
  { collection: 'offers', name: 'status_region_dateCreation', replacedBy: 'status_region_dateCreation_id' },
  { collection: 'offers', name: 'offer_facets', replacedBy: 'offer_facets_source' },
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
 * Crée les collections d'offres en zstd si besoin, puis les index manquants,
 * puis supprime les index remplacés. Renvoie les noms des index créés.
 */
export async function ensureIndexes(db: Db): Promise<string[]> {
  await ensureCompressedCollections(db);
  const created: string[] = [];
  for (const index of REQUIRED_INDEXES) {
    if (await indexExists(db, index.collection, index.name)) continue;
    await db.collection(index.collection).createIndex(index.keys, { ...index.options, name: index.name });
    created.push(`${index.collection}.${index.name}`);
  }
  await dropObsoleteIndexes(db);
  return created;
}

/** Supprime les index de `OBSOLETE_INDEXES` encore présents ; renvoie leurs noms. */
export async function dropObsoleteIndexes(db: Db): Promise<string[]> {
  const dropped: string[] = [];
  for (const index of OBSOLETE_INDEXES) {
    if (!(await indexExists(db, index.collection, index.name))) continue;
    await db.collection(index.collection).dropIndex(index.name);
    dropped.push(`${index.collection}.${index.name}`);
  }
  return dropped;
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
