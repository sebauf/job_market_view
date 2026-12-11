import type { JobProfile, ProfileItem, ProfileKind } from '@/lib/api';
import { formatDay, formatShare } from '@/lib/format';
import { SOURCE_URL } from './SourceNote';

/** « +4 pts », « −2 pts » ; rien sous un demi-point (arrondi à zéro). */
export function trendText(points: number | null): string | null {
  if (points === null) return null;
  const rounded = Math.round(points);
  if (rounded === 0) return null;
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)} pt${Math.abs(rounded) > 1 ? 's' : ''}`;
}

/**
 * Ce que demandent les offres ouvertes d'un métier : compétences, qualités,
 * permis, langues, expérience et organisation du travail, en part des offres.
 * Barres d'une seule teinte, comme les contrats ; la part exigée et la
 * tendance en clair à droite ; les compétences de la fiche ROME marquées.
 */
export function JobProfileSection({ profile }: { profile: JobProfile }) {
  if (profile.date === null) {
    return <p className="text-sm text-muted">Profil des offres pas encore calculé pour ce métier.</p>;
  }
  if (profile.belowSample) {
    return (
      <p className="text-sm text-muted">
        Trop peu d’offres ouvertes ({profile.openOffers}, moins de {profile.minSample}) pour publier des parts.
      </p>
    );
  }
  const [skills, ...others] = profile.kinds.filter((kind) => kind.items.length > 0);

  return (
    <div className="space-y-4 text-sm">
      {profile.rising.length > 0 && profile.previousDate !== null && (
        <div className="rounded-xl bg-surface-hover px-3 py-2">
          <p className="text-xs font-medium text-foreground">En hausse depuis le {formatDay(profile.previousDate)}</p>
          <ul className="mt-1 space-y-0.5">
            {profile.rising.map((item) => (
              <li key={`${item.kind}|${item.label}`} className="flex justify-between gap-2">
                <span>
                  {item.label} <span className="text-faint">· {item.kindLabel.toLowerCase()}</span>
                </span>
                <span className="tabular-nums text-muted">
                  {formatShare(item.share)} <span className="text-foreground font-medium">{trendText(item.trendPoints)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {skills && <KindBlock kind={skills} />}
      <div className="grid gap-4 md:grid-cols-2">
        {others.map((kind) => (
          <KindBlock key={kind.kind} kind={kind} />
        ))}
      </div>
      {profile.referentialNotCited.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs text-accent">
            {profile.referentialNotCited.length} compétence{profile.referentialNotCited.length > 1 ? 's' : ''} de la
            fiche ROME absente{profile.referentialNotCited.length > 1 ? 's' : ''} des plus citées par les offres
          </summary>
          <ul className="mt-1 list-disc pl-5 text-muted">
            {profile.referentialNotCited.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </details>
      )}
      <p className="text-xs text-faint leading-relaxed">
        Part des {profile.openOffers.toLocaleString('fr-FR')} offres ouvertes qui citent l’élément ; « exigé » : part
        qui l’exige plutôt que le souhaiter. Tendance en points depuis la photographie de comparaison, quand elle a au
        moins quatre semaines. « Fiche ROME » : même libellé qu’une compétence principale du métier. Source :{' '}
        <a href={SOURCE_URL} className="underline hover:text-muted" target="_blank" rel="noopener noreferrer">
          France Travail, API Offres d’emploi
        </a>
        , offres ouvertes du {formatDay(profile.date)}.
      </p>
    </div>
  );
}

function KindBlock({ kind }: { kind: ProfileKind }) {
  const largest = Math.max(...kind.items.map((item) => item.share));
  return (
    <div>
      <h3 className="text-sm font-medium text-foreground">
        {kind.label}{' '}
        <span className="text-xs font-normal text-faint">· renseigné dans {formatShare(kind.filledShare)} des offres</span>
      </h3>
      <ul className="mt-2 space-y-2">
        {kind.items.map((item) => (
          <ItemBar key={item.label} item={item} largest={largest} />
        ))}
      </ul>
    </div>
  );
}

function ItemBar({ item, largest }: { item: ProfileItem; largest: number }) {
  const trend = trendText(item.trendPoints);
  return (
    <li>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-foreground">
          {item.label}
          {item.inReferential && (
            <span className="ml-1.5 rounded bg-surface-hover px-1 text-[10px] text-muted">fiche ROME</span>
          )}
        </span>
        <span className="shrink-0 text-muted tabular-nums">
          {formatShare(item.share)}
          {item.requiredShare > 0 && <span className="text-faint"> · exigé {formatShare(item.requiredShare)}</span>}
          {trend && <span className="ml-1 font-medium text-foreground">{trend}</span>}
        </span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-surface-hover" aria-hidden>
        <div
          className="h-1.5 rounded-full bg-chart"
          style={{ width: `${largest > 0 ? Math.max((item.share / largest) * 100, 1) : 0}%` }}
        />
      </div>
    </li>
  );
}
