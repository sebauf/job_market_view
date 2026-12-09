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

/** Crée les index manquants. Renvoie les noms de ceux effectivement créés. */
export async function ensureIndexes(db: Db): Promise<string[]> {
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
 * encore (base neuve, avant le premier balayage). Ce n'est pas une erreur :
 * `createIndex` créera la collection avec l'index.
 */
async function indexExists(db: Db, collection: string, name: string): Promise<boolean> {
  try {
    return await db.collection(collection).indexExists(name);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === NAMESPACE_NOT_FOUND) return false;
    throw error;
  }
}
