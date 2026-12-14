import { CONTRACT_CATEGORY_LABELS, ContractCategoryValue, isContractCategory } from 'src/shared/domain/contract-category';
import { REGION_NAMES } from 'src/shared/domain/region-names';
import { InvalidQuestion } from './offers.errors';
import { contractCited, fold, regionsCited, salariesCited } from './question-clues';
import { MAX_QUERY_LENGTH, MAX_SALARY_BOUND } from './offer-search';

/**
 * Recherche en langage naturel : une question (« CDI de développeur à Lyon,
 * plus de 45k ») devient les **filtres existants** de la liste d'offres.
 *
 * Le modèle de langage ne fait que proposer un objet JSON contraint par
 * `INTERPRETATION_SCHEMA` ; tout ce qu'il rend repasse ici, en fonctions
 * pures, avant de devenir une recherche : une valeur hors liste ou hors bornes
 * est **écartée et signalée** (`ignored`), jamais transmise telle quelle. Le
 * modèle ne décide donc d'aucune requête en base, il ne fait que remplir un
 * formulaire que l'utilisateur voit et peut corriger.
 *
 * Deuxième garde, contre les filtres **inventés** (fréquents avec un petit
 * modèle) : région, contrat et salaire ne sont gardés que si la question
 * elle-même les dit (`question-clues.ts`). Une région ou un salaire que la
 * question donne sans ambiguïté remplace celui du modèle s'ils diffèrent.
 */

/** Longueur maximale d'une question, en caractères : deux ou trois phrases, un prompt court sur CPU. */
export const MAX_QUESTION_LENGTH = 300;

/**
 * Contrats que le modèle peut proposer. `other` et `unknown` sont des restes
 * de classement du pipeline, pas des choix qu'on demande en langage naturel.
 */
export const ASKABLE_CONTRACTS = ['cdi', 'cdd', 'interim', 'seasonal', 'self_employed'] as const;

/**
 * Lecture des montants que le modèle recopie sans les convertir. Un salaire
 * annuel brut temps plein ne descend pas sous le SMIC (≈ 22 800 € au 1er décembre 2026,
 * cf. pipeline/src/refine/minimum_wage.py) : un nombre plus petit est donc
 * une autre unité. Mêmes plages que la correction de période du pipeline
 * (normalisation v3) : 1 000 à 10 000 = mensuel ; en dessous de 1 000, des
 * milliers (« 45k » recopié 45).
 */
const THOUSANDS_MAX = 999;
const MONTHLY_MIN = 1_000;
const MONTHLY_MAX = 10_000;
/** Sous ce montant, « 3 » ou « 12 » ne sont pas des k€ plausibles : plutôt une durée ou un nombre de postes. */
const THOUSANDS_MIN = 10;
const MONTHS_PER_YEAR = 12;

/** Ce que le modèle doit rendre : clés anglaises, valeurs contraintes par `INTERPRETATION_SCHEMA`. */
export interface Interpretation {
  keywords: string | null;
  region: string | null;
  contract: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
}

/** Filtres de la liste d'offres, sous la forme des paramètres de `/offers`. */
export interface SearchCriteria {
  q: string | null;
  /** Code INSEE de la région. */
  region: string | null;
  contract: ContractCategoryValue | null;
  salaryMin: number | null;
  salaryMax: number | null;
}

export interface InterpretedQuestion {
  question: string;
  criteria: SearchCriteria;
  /** Propositions du modèle écartées, en clair (« région inconnue : Lyonnais »). */
  ignored: string[];
}

const REGION_LIST = Object.values(REGION_NAMES);

/**
 * Schéma JSON imposé à la sortie du modèle (Ollama le traduit en grammaire :
 * le modèle ne peut pas écrire autre chose). Les listes fermées (régions,
 * contrats) y sont des `enum`, ce qui évite la plupart des écarts.
 */
export const INTERPRETATION_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    keywords: { type: ['string', 'null'] },
    region: { enum: [...REGION_LIST, null] },
    contract: { enum: [...ASKABLE_CONTRACTS, null] },
    salaryMin: { type: ['integer', 'null'] },
    salaryMax: { type: ['integer', 'null'] },
  },
  required: ['keywords', 'region', 'contract', 'salaryMin', 'salaryMax'],
  additionalProperties: false,
});

/**
 * Consigne système. Courte à dessein : sur un CPU, lire le prompt coûte plus
 * que d'écrire la réponse ; elle est identique d'un appel à l'autre, ce qui
 * permet au serveur de garder son calcul en cache (préfixe commun).
 */
export const INTERPRETATION_INSTRUCTIONS = [
  "Tu convertis une recherche d'emploi en France en filtres JSON. Réponds uniquement par le JSON demandé.",
  'N’invente rien : un champ que la question ne dit pas explicitement vaut null.',
  '- keywords : le métier ou l’intitulé du poste, 1 à 4 mots, sans lieu, contrat ni salaire ; null si absent.',
  `- region : seulement si la question cite un lieu ; la région administrative de ce lieu (une ville donne sa région : Lyon → Auvergne-Rhône-Alpes, Paris → Île-de-France), parmi : ${REGION_LIST.join(', ')}. Télétravail ou aucun lieu : null.`,
  `- contract : seulement si la question nomme le contrat : ${ASKABLE_CONTRACTS.map((c) => `${c} (${CONTRACT_CATEGORY_LABELS[c]})`).join(', ')}. Un métier ne dit pas le contrat. Alternance, stage ou rien : null.`,
  '- salaryMin, salaryMax : seulement si la question donne un montant ; en euros brut PAR AN, nombre entier. 45k = 45000. Mensuel (« par mois », ou entre 1000 et 10000 € sans « par an ») : multiplie par 12 (2000 euros = 24000). Horaire (« de l’heure », « /h ») : multiplie par 1820 (12 euros de l’heure = 21840).',
  'Exemple : « CDI de développeur Python à Lyon, au moins 45k » → {"keywords":"développeur python","region":"Auvergne-Rhône-Alpes","contract":"cdi","salaryMin":45000,"salaryMax":null}',
  'Exemple : « boulot de serveur cet été en Bretagne » → {"keywords":"serveur","region":"Bretagne","contract":"seasonal","salaryMin":null,"salaryMax":null}',
  'Exemple : « aide-soignant » → {"keywords":"aide-soignant","region":null,"contract":null,"salaryMin":null,"salaryMax":null}',
].join('\n');

/** Question validée : texte non vide, espaces réduits, au plus `MAX_QUESTION_LENGTH` caractères. */
export function parseQuestion(raw: unknown): string {
  if (typeof raw !== 'string' || raw.trim() === '') throw new InvalidQuestion('la question est vide');
  const question = raw.trim().replace(/\s+/g, ' ');
  if (question.length > MAX_QUESTION_LENGTH) {
    throw new InvalidQuestion(`la question dépasse ${MAX_QUESTION_LENGTH} caractères`);
  }
  return question;
}

/** Clé de cache d'une question : casse, accents et ponctuation ignorés. */
export function questionKey(question: string): string {
  return fold(question);
}

/**
 * Filtres tirés de la réponse du modèle, confrontés à la question. Ne lève
 * jamais : une réponse mal formée donne des filtres vides et une raison
 * dans `ignored`.
 */
export function toSearchCriteria(raw: unknown, question: string): { criteria: SearchCriteria; ignored: string[] } {
  const ignored: string[] = [];
  const answer: Partial<Record<keyof Interpretation, unknown>> = isRecord(raw) ? raw : {};
  if (!isRecord(raw)) ignored.push('réponse du modèle illisible');

  const salary = salaryRange(answer.salaryMin, answer.salaryMax, ignored);
  const proposed: SearchCriteria = {
    q: keywords(answer.keywords),
    region: regionCode(answer.region, ignored),
    contract: contract(answer.contract, ignored),
    salaryMin: salary.min,
    salaryMax: salary.max,
  };
  return { criteria: groundInQuestion(proposed, question, ignored), ignored };
}

/** Ne garde que ce que la question dit ; corrige région et salaire quand elle les donne sans ambiguïté. */
function groundInQuestion(proposed: SearchCriteria, question: string, ignored: string[]): SearchCriteria {
  // Ordre des contrôles = ordre des messages dans `ignored`.
  const region = groundRegion(proposed.region, regionsCited(question), ignored);
  const contract = groundContract(proposed.contract, question, ignored);
  const salaries = salariesCited(question);
  let salaryMin = groundSalary(proposed.salaryMin, salaries, 'minimum', ignored);
  let salaryMax = groundSalary(proposed.salaryMax, salaries, 'maximum', ignored);
  if (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) [salaryMin, salaryMax] = [salaryMax, salaryMin];
  return { q: proposed.q, region, contract, salaryMin, salaryMax };
}

function groundRegion(region: string | null, cited: Set<string>, ignored: string[]): string | null {
  if (region !== null && cited.has(region)) return region;
  if (cited.size === 1) {
    const [only] = cited;
    if (region !== null) ignored.push(`région corrigée d’après la question : ${REGION_NAMES[region]} → ${REGION_NAMES[only]}`);
    return only;
  }
  if (region !== null) ignored.push(`région absente de la question : ${REGION_NAMES[region]}`);
  return null;
}

function groundContract(
  value: ContractCategoryValue | null,
  question: string,
  ignored: string[],
): ContractCategoryValue | null {
  if (value === null || contractCited(question, value)) return value;
  ignored.push(`contrat absent de la question : ${CONTRACT_CATEGORY_LABELS[value]}`);
  return null;
}

function groundSalary(value: number | null, cited: number[], bound: string, ignored: string[]): number | null {
  if (value === null || cited.includes(value)) return value;
  if (cited.length === 1) {
    ignored.push(`salaire ${bound} corrigé d’après la question : ${value} → ${cited[0]}`);
    return cited[0];
  }
  ignored.push(`salaire ${bound} absent de la question : ${value}`);
  return null;
}

function keywords(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().replace(/\s+/g, ' ');
  if (text === '') return null;
  if (text.length <= MAX_QUERY_LENGTH) return text;
  // Coupe au dernier mot entier : un mot tronqué ne trouverait rien en recherche plein texte.
  const cut = text.slice(0, MAX_QUERY_LENGTH + 1);
  return cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : MAX_QUERY_LENGTH).trim();
}

function regionCode(raw: unknown, ignored: string[]): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'string') {
    if (Object.hasOwn(REGION_NAMES, raw.trim())) return raw.trim();
    const wanted = fold(raw);
    const match = Object.entries(REGION_NAMES).find(([, name]) => fold(name) === wanted);
    if (match) return match[0];
  }
  ignored.push(`région inconnue : ${String(raw)}`);
  return null;
}

function contract(raw: unknown, ignored: string[]): ContractCategoryValue | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : raw;
  if (isContractCategory(value) && (ASKABLE_CONTRACTS as readonly string[]).includes(value)) return value;
  ignored.push(`contrat inconnu : ${String(raw)}`);
  return null;
}

function salaryRange(rawMin: unknown, rawMax: unknown, ignored: string[]): { min: number | null; max: number | null } {
  const min = annualSalary(rawMin, 'minimum', ignored);
  const max = annualSalary(rawMax, 'maximum', ignored);
  // Bornes inversées : l'intention (une fourchette) est claire, l'ordre est une étourderie.
  if (min !== null && max !== null && min > max) return { min: max, max: min };
  return { min, max };
}

/** Montant annuel brut en euros ; k€ et mensuels convertis (cf. constantes), le reste écarté. */
export function annualSalary(raw: unknown, bound: string, ignored: string[]): number | null {
  if (raw === null || raw === undefined) return null;
  const value = typeof raw === 'number' ? raw : Number.NaN;
  let annual: number | null = null;
  if (Number.isFinite(value) && value >= THOUSANDS_MIN) {
    if (value <= THOUSANDS_MAX) annual = value * 1_000;
    else if (value >= MONTHLY_MIN && value <= MONTHLY_MAX) annual = value * MONTHS_PER_YEAR;
    else if (value <= MAX_SALARY_BOUND) annual = value;
  }
  if (annual === null || annual > MAX_SALARY_BOUND) {
    ignored.push(`salaire ${bound} invraisemblable : ${String(raw)}`);
    return null;
  }
  return Math.round(annual);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
