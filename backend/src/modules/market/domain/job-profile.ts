/**
 * Profil des offres d'un métier : ce que les employeurs demandent
 * (compétences, qualités, permis, langues, expérience) et annoncent du poste
 * (horaires), photographié chaque nuit par le pipeline dans
 * `job_profiles_daily` (pipeline/src/aggregate/job_profiles.py).
 *
 * Le pipeline ne livre que des comptes ; les parts, leur masquage et la
 * tendance se décident ici, une seule fois.
 */

export const PROFILE_KINDS = ['skills', 'qualities', 'licences', 'languages', 'schedules', 'experience'] as const;
export type ProfileKind = (typeof PROFILE_KINDS)[number];

export interface ProfileItem {
  key: string;
  label: string;
  /** Offres ouvertes qui citent l'élément. */
  offers: number;
  /** Dont offres qui l'exigent (plutôt que le souhaiter). */
  required: number;
}

/** Une ligne de `job_profiles_daily`. */
export interface JobProfileSnapshot {
  romeCode: string;
  /** `AAAA-MM-JJ`, jour de la photographie (heure de Paris). */
  date: string;
  openOffers: number;
  offersWith: Record<ProfileKind, number>;
  items: Record<ProfileKind, ProfileItem[]>;
}

/**
 * Offres ouvertes sous lesquelles on ne publie aucune part : 30. Sous ce
 * seuil, une offre de plus ou de moins déplace une part de plus de 3 points
 * d'un jour à l'autre. Même seuil, par cohérence, que la médiane de salaire
 * (`MIN_SALARY_SAMPLE`).
 */
export const MIN_PROFILE_SAMPLE = 30;

/** Recul de la tendance : 90 jours (un trimestre), en jours. */
export const TREND_WINDOW_DAYS = 90;

/**
 * Recul minimal pour publier une tendance : 28 jours. Plus court, l'écart
 * entre deux photographies tient surtout au renouvellement aléatoire du
 * stock (une offre vit en moyenne quelques semaines).
 */
export const MIN_TREND_SPAN_DAYS = 28;

/**
 * Hausse minimale, en points de pourcentage, pour qu'un élément soit dit « en
 * hausse » : 3 points. En dessous, l'écart n'est pas distinguable des
 * variations d'un jour à l'autre sur un métier de quelques centaines d'offres
 * (écart-type d'une part de 20 % sur 300 offres : environ 2,3 points).
 */
export const MIN_RISE_POINTS = 3;

/** Éléments affichés par genre, et éléments « en hausse » au plus. */
export const VISIBLE_ITEMS = 10;
export const MAX_RISING_ITEMS = 5;

/** Part (0 à 1) d'un compte sur les offres ouvertes ; `null` sous le seuil de publication. */
export function shareOf(count: number, openOffers: number): number | null {
  if (openOffers < MIN_PROFILE_SAMPLE) return null;
  return count / openOffers;
}

/** Jours entre deux dates `AAAA-MM-JJ`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** Jour `AAAA-MM-JJ` décalé de `days` jours (négatif : en arrière). */
export function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Évolution de la part d'un élément, en points de pourcentage, entre la
 * photographie de référence et l'actuelle ; `null` si le recul est trop court
 * ou si l'une des deux n'a pas assez d'offres. Un élément absent du palmarès
 * de référence compte comme 0 offre (il était sous le dernier gardé).
 */
export function trendPoints(
  key: string,
  kind: ProfileKind,
  current: JobProfileSnapshot,
  previous: JobProfileSnapshot | null,
): number | null {
  if (previous === null || daysBetween(previous.date, current.date) < MIN_TREND_SPAN_DAYS) return null;
  const now = shareOf(countOf(current, kind, key), current.openOffers);
  const before = shareOf(countOf(previous, kind, key), previous.openOffers);
  if (now === null || before === null) return null;
  return (now - before) * 100;
}

function countOf(snapshot: JobProfileSnapshot, kind: ProfileKind, key: string): number {
  return snapshot.items[kind]?.find((item) => item.key === key)?.offers ?? 0;
}

/**
 * Forme de comparaison d'un libellé : sans accents, minuscules, ponctuation
 * réduite à un espace — la même que `fold` du pipeline (refine/text.py).
 */
export function foldLabel(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
