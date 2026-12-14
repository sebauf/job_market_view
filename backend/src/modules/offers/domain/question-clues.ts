import { ContractCategoryValue } from 'src/shared/domain/contract-category';
import { REGION_NAMES } from 'src/shared/domain/region-names';

/**
 * Indices **lus dans la question elle-même**, sans modèle : régions et villes
 * citées, mots de contrat, montants. Ils servent à n'accepter de la réponse
 * du modèle que ce que la question dit vraiment. Un petit modèle (1,5B)
 * invente volontiers : « infirmier en Bretagne » lui donnait un contrat
 * d'indépendant, « boulanger à Lyon » l'Île-de-France (relevé en production,
 * 2026-12-14).
 *
 * Toutes les comparaisons se font sur le texte plié (`fold` : minuscules,
 * sans accents, ponctuation → espace) et par mots entiers.
 */

/**
 * Autres noms courants des régions (anciennes régions d'avant 2016, sigles).
 * « Centre » seul est écarté : « centre-ville », « centre d'appels ».
 */
const REGION_ALIASES: Readonly<Record<string, readonly string[]>> = {
  '04': ['reunion'],
  '11': ['idf', 'region parisienne'],
  '24': ['centre val de loire'],
  '27': ['bourgogne', 'franche comte'],
  '32': ['nord pas de calais', 'picardie'],
  '44': ['alsace', 'lorraine', 'champagne ardenne'],
  '75': ['aquitaine', 'limousin', 'poitou charentes'],
  '76': ['languedoc roussillon', 'midi pyrenees'],
  '84': ['aura', 'rhone alpes', 'auvergne'],
  '93': ['paca', 'provence', 'cote d azur'],
};

/**
 * Villes reconnues, par région : préfectures de région et de département
 * les plus peuplées, grandes villes. Liste volontairement **courte et sans
 * homonyme ambigu** (Saint-Denis existe en Île-de-France et à La Réunion :
 * absente). Une ville absente n'est pas une erreur : le filtre de région est
 * seulement écarté, et cité dans `ignored`.
 */
const CITIES: Readonly<Record<string, readonly string[]>> = {
  '01': ['pointe a pitre', 'basse terre'],
  '02': ['fort de france'],
  '03': ['cayenne'],
  '06': ['mamoudzou'],
  '11': ['paris', 'versailles', 'nanterre', 'creteil', 'montreuil', 'argenteuil', 'cergy', 'evry', 'melun', 'la defense', 'boulogne billancourt'],
  '24': ['orleans', 'tours', 'bourges', 'blois', 'chartres', 'chateauroux'],
  '27': ['dijon', 'besancon', 'belfort', 'auxerre', 'chalon sur saone', 'macon', 'nevers'],
  '28': ['rouen', 'caen', 'le havre', 'cherbourg', 'evreux', 'alencon', 'dieppe'],
  '32': ['lille', 'amiens', 'roubaix', 'tourcoing', 'dunkerque', 'calais', 'beauvais', 'arras', 'valenciennes'],
  '44': ['strasbourg', 'reims', 'metz', 'nancy', 'mulhouse', 'colmar', 'troyes', 'charleville mezieres', 'epinal'],
  '52': ['nantes', 'angers', 'le mans', 'saint nazaire', 'la roche sur yon', 'laval', 'cholet'],
  '53': ['rennes', 'brest', 'quimper', 'lorient', 'vannes', 'saint malo', 'saint brieuc'],
  '75': ['bordeaux', 'limoges', 'poitiers', 'la rochelle', 'pau', 'bayonne', 'biarritz', 'angouleme', 'niort', 'perigueux'],
  '76': ['toulouse', 'montpellier', 'nimes', 'perpignan', 'beziers', 'carcassonne', 'albi', 'tarbes'],
  '84': ['lyon', 'villeurbanne', 'grenoble', 'saint etienne', 'clermont ferrand', 'annecy', 'chambery', 'valence', 'roanne'],
  '93': ['marseille', 'nice', 'toulon', 'aix en provence', 'avignon', 'cannes', 'antibes'],
  '94': ['ajaccio', 'bastia'],
};

/** Mots qui disent le contrat. Rien pour l'alternance ou le stage : non proposés au modèle. */
const CONTRACT_WORDS: Readonly<Record<string, readonly string[]>> = {
  cdi: ['cdi', 'duree indeterminee'],
  cdd: ['cdd', 'duree determinee'],
  interim: ['interim', 'interimaire', 'mission d interim'],
  seasonal: ['saisonnier', 'saisonniere', 'saison', 'saisonniers', 'ete', 'estival', 'estivale', 'vendanges'],
  self_employed: ['independant', 'independante', 'freelance', 'free lance', 'auto entrepreneur', 'micro entrepreneur', 'franchise', 'liberal', 'liberale'],
};

/**
 * Lecture d'un montant en brut annuel, mêmes plages que `annualSalary` : un
 * brut annuel temps plein ne descend pas sous le SMIC (≈ 22 800 € au
 * 1er décembre 2026, pipeline/src/refine/minimum_wage.py).
 */
const THOUSANDS = 1_000;
const MONTHLY_MIN = 1_000;
const MONTHLY_MAX = 10_000;
const MONTHS_PER_YEAR = 12;
/** Sous ce nombre, ce n'est pas un salaire en milliers (« 3 postes », « 35 h »). */
const THOUSANDS_MIN = 10;
/** Unités (texte plié) qui font d'un nombre autre chose qu'un salaire : « 35h », « 3 ans ». */
const NOT_MONEY_UNITS = /^(h|heures?|ans?|annees?|mois|jours?|km|semaines?|postes?|personnes?)\b/;
/** Précision d'un montant annuel (texte plié) : « 30000 euros par an », « 28 000 € brut annuel ». */
const ANNUAL_HINT = /^(euros? |e )?(bruts? )?(par an|annuels?|l an|an)\b/;

export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function mentions(foldedQuestion: string, phrase: string): boolean {
  return ` ${foldedQuestion} `.includes(` ${phrase} `);
}

/** Régions que la question cite, par leur nom, un autre nom courant ou une ville connue. */
export function regionsCited(question: string): Set<string> {
  const folded = fold(question);
  const cited = new Set<string>();
  for (const [code, name] of Object.entries(REGION_NAMES)) {
    const phrases = [fold(name), ...(REGION_ALIASES[code] ?? []), ...(CITIES[code] ?? [])];
    if (phrases.some((phrase) => mentions(folded, phrase))) cited.add(code);
  }
  return cited;
}

/** Vrai si la question contient un mot de ce contrat. */
export function contractCited(question: string, contract: ContractCategoryValue): boolean {
  const folded = fold(question);
  return (CONTRACT_WORDS[contract] ?? []).some((word) => mentions(folded, word));
}

/**
 * Montants de la question, convertis en brut annuel : « 45k » → 45 000,
 * « 2000 euros » → 24 000 (mensuel), « 38 000 € » → 38 000. Nombres suivis
 * d'une unité qui n'est pas de l'argent (« 35h », « 3 ans ») ignorés.
 */
export function salariesCited(question: string): number[] {
  const amounts: number[] = [];
  const pattern = /(\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+)(?:,\d+)?\s*(k(?![a-z]))?/gi;
  for (const match of question.matchAll(pattern)) {
    const after = fold(question.slice((match.index ?? 0) + match[0].length));
    if (!match[2] && NOT_MONEY_UNITS.test(after)) continue;
    const value = Number(match[1].replace(/[ \u00a0\u202f.]/g, ''));
    const annual = toAnnual(value, Boolean(match[2]), ANNUAL_HINT.test(after));
    if (annual !== null) amounts.push(annual);
  }
  return amounts;
}

function toAnnual(value: number, thousands: boolean, saidAnnual: boolean): number | null {
  if (thousands) return value * THOUSANDS;
  if (saidAnnual && value >= MONTHLY_MIN) return value;
  if (value < THOUSANDS_MIN) return null;
  if (value < MONTHLY_MIN) return value * THOUSANDS;
  if (value <= MONTHLY_MAX) return value * MONTHS_PER_YEAR;
  return value;
}
