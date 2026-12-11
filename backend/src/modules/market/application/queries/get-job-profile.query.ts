import { Injectable } from '@nestjs/common';
import { RomeCode } from 'src/shared/domain/rome-code';
import {
  foldLabel,
  JobProfileSnapshot,
  MAX_RISING_ITEMS,
  MIN_PROFILE_SAMPLE,
  MIN_RISE_POINTS,
  PROFILE_KINDS,
  ProfileKind,
  shareOf,
  shiftDay,
  TREND_WINDOW_DAYS,
  trendPoints,
  VISIBLE_ITEMS,
} from '../../domain/job-profile';
import { MarketReadModel } from '../ports/market.read-model';

/** Titre de chaque genre, tel qu'affiché. */
export const PROFILE_KIND_LABELS: Record<ProfileKind, string> = {
  skills: 'Compétences',
  qualities: 'Qualités professionnelles',
  licences: 'Permis',
  languages: 'Langues',
  schedules: 'Organisation du travail',
  experience: 'Expérience',
};

export interface ProfileItemView {
  label: string;
  /** Part des offres ouvertes qui citent l'élément (0 à 1). */
  share: number;
  /** Part des offres ouvertes qui l'exigent. */
  requiredShare: number;
  /** Évolution de la part en points depuis `previousDate` ; `null` sans recul suffisant. */
  trendPoints: number | null;
  /** Compétence parmi les compétences principales de la fiche ROME (même libellé) ; `null` hors compétences ou sans fiche. */
  inReferential: boolean | null;
}

export interface ProfileKindView {
  kind: ProfileKind;
  label: string;
  /** Part des offres ouvertes qui renseignent au moins un élément de ce genre. */
  filledShare: number;
  items: ProfileItemView[];
}

export interface RisingItemView {
  kind: ProfileKind;
  kindLabel: string;
  label: string;
  share: number;
  trendPoints: number;
}

export interface JobProfileView {
  romeCode: string;
  /** Jour de la photographie (`AAAA-MM-JJ`) ; `null` tant que le pipeline n'a rien écrit. */
  date: string | null;
  /** Jour de la photographie de comparaison des tendances ; `null` sans recul suffisant. */
  previousDate: string | null;
  openOffers: number;
  minSample: number;
  /** Vrai si le métier a trop peu d'offres ouvertes : aucune part n'est publiée. */
  belowSample: boolean;
  kinds: ProfileKindView[];
  rising: RisingItemView[];
  /** Compétences principales de la fiche ROME absentes des compétences les plus citées par les offres. */
  referentialNotCited: string[];
}

/**
 * Ce que les offres d'un métier demandent : compétences, qualités, permis,
 * langues, expérience, organisation du travail ; parts sur les offres
 * ouvertes, tendance sur 90 jours, rapprochement avec la fiche ROME 4.0.
 */
@Injectable()
export class GetJobProfileQuery {
  constructor(private readonly market: MarketReadModel) {}

  async execute(input: { rome?: unknown }): Promise<JobProfileView> {
    const rome = RomeCode.create(input.rome);
    const current = await this.market.latestJobProfile(rome.value);
    if (current === null) return emptyView(rome.value);
    const [previous, sheet] = await Promise.all([
      this.market.jobProfileOnOrBefore(rome.value, shiftDay(current.date, -TREND_WINDOW_DAYS)),
      this.market.jobSheet(rome.value),
    ]);
    const referential = sheet === null || sheet.detailsSeenAt === null ? null : sheet.keySkills.map((skill) => skill.label);
    return buildJobProfileView(current, previous, referential);
  }
}

/** Fonction pure : la vue d'un profil, à partir de deux photographies et des compétences de la fiche ROME. */
export function buildJobProfileView(
  current: JobProfileSnapshot,
  previous: JobProfileSnapshot | null,
  referentialSkills: string[] | null,
): JobProfileView {
  const belowSample = current.openOffers < MIN_PROFILE_SAMPLE;
  const referential = referentialSkills === null ? null : new Set(referentialSkills.map(foldLabel));
  const allKinds = belowSample ? [] : PROFILE_KINDS.map((kind) => kindView(kind, current, previous, referential));
  const trendKnown = allKinds.some((kind) => kind.items.some((item) => item.trendPoints !== null));
  const kinds = allKinds.map((kind) => ({ ...kind, items: kind.items.slice(0, VISIBLE_ITEMS) }));
  return {
    romeCode: current.romeCode,
    date: current.date,
    previousDate: trendKnown && previous !== null ? previous.date : null,
    openOffers: current.openOffers,
    minSample: MIN_PROFILE_SAMPLE,
    belowSample,
    kinds,
    rising: risingItems(allKinds),
    referentialNotCited: belowSample || referentialSkills === null ? [] : notCited(referentialSkills, current),
  };
}

function kindView(
  kind: ProfileKind,
  current: JobProfileSnapshot,
  previous: JobProfileSnapshot | null,
  referential: Set<string> | null,
): ProfileKindView {
  const share = (count: number) => shareOf(count, current.openOffers) ?? 0;
  return {
    kind,
    label: PROFILE_KIND_LABELS[kind],
    filledShare: share(current.offersWith[kind] ?? 0),
    items: (current.items[kind] ?? []).map((item) => ({
      label: item.label,
      share: share(item.offers),
      requiredShare: share(item.required),
      trendPoints: trendPoints(item.key, kind, current, previous),
      inReferential: kind === 'skills' && referential !== null ? referential.has(foldLabel(item.label)) : null,
    })),
  };
}

/** Les éléments dont la part a le plus monté, au-delà de `MIN_RISE_POINTS` ; puis on tronque l'affichage. */
function risingItems(kinds: ProfileKindView[]): RisingItemView[] {
  return kinds
    .flatMap((kind) =>
      kind.items
        .filter((item): item is ProfileItemView & { trendPoints: number } => (item.trendPoints ?? 0) >= MIN_RISE_POINTS)
        .map((item) => ({ kind: kind.kind, kindLabel: kind.label, label: item.label, share: item.share, trendPoints: item.trendPoints })),
    )
    .sort((a, b) => b.trendPoints - a.trendPoints)
    .slice(0, MAX_RISING_ITEMS);
}

function notCited(referentialSkills: string[], current: JobProfileSnapshot): string[] {
  const cited = new Set((current.items.skills ?? []).map((item) => foldLabel(item.label)));
  return [...new Set(referentialSkills)].filter((label) => !cited.has(foldLabel(label)));
}

function emptyView(romeCode: string): JobProfileView {
  return {
    romeCode,
    date: null,
    previousDate: null,
    openOffers: 0,
    minSample: MIN_PROFILE_SAMPLE,
    belowSample: true,
    kinds: [],
    rising: [],
    referentialNotCited: [],
  };
}
