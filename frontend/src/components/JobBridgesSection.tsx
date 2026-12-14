import Link from 'next/link';
import type { Bridge, JobBridges } from '@/lib/api';
import { formatCount, formatDay, formatEuros } from '@/lib/format';
import { ratioText } from './JobseekersSection';
import { LinkPending } from './LinkPending';

/** « +3 500 € », « −1 200 € » ; `null` si l'écart n'est pas publié. */
export function salaryGapText(gap: number | null): string | null {
  if (gap === null || gap === 0) return null;
  return `${gap > 0 ? '+' : '−'}${formatEuros(Math.abs(gap))}`;
}

/**
 * Passerelles de reconversion : métiers dont la fiche ROME partage le plus de
 * compétences principales avec ce métier. Pour chacun, de quoi comparer :
 * offres ouvertes, salaire médian et son écart, demandeurs par offre ; les
 * compétences partagées en clair, l'accès réglementé signalé.
 */
export function JobBridgesSection({ bridges, href }: { bridges: JobBridges; href: (romeCode: string) => string }) {
  if (!bridges.detailed) {
    return <p className="text-sm text-muted">Fiche ROME de ce métier pas encore détaillée : passerelles indisponibles.</p>;
  }
  if (bridges.bridges.length === 0) {
    return (
      <p className="text-sm text-muted">
        Aucun métier ne partage au moins {bridges.minSharedSkills} compétences principales avec celui-ci.
      </p>
    );
  }
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-muted">
        Ce métier : {formatCount(bridges.source.openOffers)} offres ouvertes
        {bridges.source.salaryMedian !== null && <>, salaire médian {formatEuros(bridges.source.salaryMedian)}</>}
        {bridges.source.jobseekersPerOffer !== null && <>, {ratioText(bridges.source.jobseekersPerOffer)} demandeurs par offre</>}.
      </p>
      <ul className="divide-y divide-border-subtle">
        {bridges.bridges.map((bridge) => (
          <BridgeRow key={bridge.romeCode} bridge={bridge} href={href(bridge.romeCode)} />
        ))}
      </ul>
      <p className="text-xs text-faint leading-relaxed">
        Proximité : compétences principales communes aux deux fiches ROME 4.0, rapportées à celles de l’une ou de
        l’autre (au moins {bridges.minSharedSkills} en commun). Une passerelle ne dispense pas d’une formation, ni d’un
        diplôme quand l’accès est réglementé. Offres et salaires : nos offres ouvertes
        {bridges.date !== null ? ` du ${formatDay(bridges.date)}` : ''} ; demandeurs par offre :
        France Travail, API Marché du travail, dernier trimestre publié.
      </p>
    </div>
  );
}

function BridgeRow({ bridge, href }: { bridge: Bridge; href: string }) {
  const gap = salaryGapText(bridge.salaryGap);
  return (
    <li className="py-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <Link href={href} className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-accent hover:underline transition-colors">
          {bridge.label}
          <LinkPending className="size-3.5 text-accent" />
        </Link>
        <span className="shrink-0 text-xs text-muted">
          {bridge.sharedSkills.length} compétences communes · {Math.round(bridge.similarity * 100)} %
        </span>
      </div>
      <p className="mt-0.5 text-xs text-muted tabular-nums">
        {formatCount(bridge.openOffers)} offres
        {bridge.salaryMedian !== null && (
          <>
            {' '}· {formatEuros(bridge.salaryMedian)}
            {gap && <span className="font-medium text-foreground"> ({gap})</span>}
          </>
        )}
        {bridge.jobseekersPerOffer !== null && <> · {ratioText(bridge.jobseekersPerOffer)} demandeurs par offre</>}
        {bridge.regulated && <span className="ml-1.5 rounded bg-surface-hover px-1 text-[10px]">accès réglementé</span>}
      </p>
      <details className="mt-1">
        <summary className="cursor-pointer text-xs text-accent">Compétences communes</summary>
        <ul className="mt-1 list-disc pl-5 text-xs text-muted">
          {bridge.sharedSkills.map((skill) => (
            <li key={skill}>{skill}</li>
          ))}
        </ul>
      </details>
    </li>
  );
}
