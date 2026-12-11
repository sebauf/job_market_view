/**
 * Mise en forme — aucune règle métier ici (seuils, médianes masquées : tout
 * vient du backend).
 *
 * Fuseau explicite : les pages sont rendues côté serveur dans un Pod en UTC ;
 * sans lui, un balayage de 1 h 30 à Paris s'afficherait à la date de la veille.
 */
export const DISPLAY_TIME_ZONE = 'Europe/Paris';

const date = new Intl.DateTimeFormat('fr-FR', { timeZone: DISPLAY_TIME_ZONE, dateStyle: 'long' });
const shortDate = new Intl.DateTimeFormat('fr-FR', { timeZone: DISPLAY_TIME_ZONE, day: 'numeric', month: 'short' });
// Les mois (`AAAA-MM`) sont des mois calendaires UTC côté backend : les
// afficher en UTC évite qu'un 1er du mois à 0 h devienne le mois précédent.
const month = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', month: 'short', year: 'numeric' });
const monthShort = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', month: 'short' });
// Jours de photographie (`AAAA-MM-JJ`) : déjà des jours de Paris côté pipeline,
// affichés tels quels (UTC) pour ne pas glisser d'un jour.
const day = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const count = new Intl.NumberFormat('fr-FR');
const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 0 });

/** « 9 décembre 2026 », date de Paris. */
export function formatDate(iso: string): string {
  return date.format(new Date(iso));
}

/** « 9 déc. », date de Paris. */
export function formatShortDate(iso: string): string {
  return shortDate.format(new Date(iso));
}

/** « 2026-11 » → « nov. 2026 ». */
export function formatMonth(yearMonth: string): string {
  return month.format(new Date(`${yearMonth}-01T00:00:00Z`));
}

/** « 2026-11 » → « nov. », pour un axe. */
export function formatMonthShort(yearMonth: string): string {
  return monthShort.format(new Date(`${yearMonth}-01T00:00:00Z`));
}

/** « 26 500 € ». */
export function formatEuros(amount: number): string {
  return euros.format(amount);
}

/** « 26,5 k€ », pour un axe ou une cellule étroite. */
export function formatKiloEuros(amount: number): string {
  return `${(amount / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k€`;
}

/** « 12 345 ». */
export function formatCount(value: number): string {
  return count.format(value);
}

/** 0,42 → « 42 % ». */
export function formatShare(share: number): string {
  return percent.format(share);
}

/** Fourchette de salaire annuel : « 25 000 € », « 25 000 – 30 000 € », ou `null`. */
export function formatSalaryRange(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  if (min === null || max === null || min === max) return formatEuros((min ?? max) as number);
  return `${count.format(Math.round(min))} – ${formatEuros(max)}`;
}

/** « 2026-12-10 » → « 10 déc. », jour d'une photographie quotidienne. */
export function formatDay(isoDay: string): string {
  return day.format(new Date(`${isoDay}T00:00:00Z`));
}

/** Durée en jours : « 12 j », « 0,5 j » sous deux jours. */
export function formatDays(days: number): string {
  const digits = days < 2 ? 1 : 0;
  return `${days.toLocaleString('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: 0 })} j`;
}

/**
 * Graphie usuelle des partenaires les plus fréquents, que l'API écrit en
 * majuscules (`origineOffre.partenaires[].nom`, décembre 2026 : DIRECTEMPLOI
 * 61 103 offres sans nom d'entreprise, INDEED 6 152). Un partenaire absent
 * de la table s'affiche tel que l'API l'écrit.
 */
const PARTNER_DISPLAY_NAMES: Record<string, string> = {
  DIRECTEMPLOI: 'DirectEmploi',
  INDEED: 'Indeed',
};

/**
 * Entreprise d'une offre : son nom, ou « Entreprise non communiquée », suivi
 * du partenaire qui a transmis l'offre quand il est connu. Rien n'est deviné
 * (cf. pipeline/src/refine/company.py).
 */
export function formatCompany(company: string | null, via: string | null): string {
  if (company !== null) return company;
  if (via === null) return 'Entreprise non communiquée';
  return `Entreprise non communiquée (offre ${PARTNER_DISPLAY_NAMES[via.toUpperCase()] ?? via})`;
}
