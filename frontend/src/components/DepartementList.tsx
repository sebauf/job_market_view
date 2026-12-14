import Link from 'next/link';
import type { DepartementStats } from '@/lib/api';
import { formatCount, formatDays } from '@/lib/format';
import { SalaryValue } from './SalaryValue';
import { LinkPending } from './LinkPending';

/** Code de la case des offres sans département précis (écrit par le pipeline). */
export const UNKNOWN_DEPARTEMENT = 'unknown';

/**
 * Départements par offres ouvertes : barre relative d'une seule teinte, nombre
 * exact, âge médian, et salaire médian à droite. Chaque département mène à sa
 * fiche (`href`), sauf la case sans département précis.
 */
export function DepartementList({
  departements,
  href,
}: {
  departements: DepartementStats[];
  href: (code: string) => string;
}) {
  if (departements.length === 0) return <p className="text-sm text-muted">Aucune offre ouverte.</p>;
  const largest = Math.max(...departements.map((d) => d.figures.openOffers));

  return (
    <ul className="divide-y divide-border-subtle">
      {departements.map((departement) => {
        const { figures } = departement;
        const content = (
          <>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 font-medium text-foreground truncate">
                  {departement.departementCode !== UNKNOWN_DEPARTEMENT && (
                    <span className="text-faint tabular-nums mr-1.5">{departement.departementCode}</span>
                  )}
                  {departement.departementName}
                </span>
                <span className="shrink-0 text-muted tabular-nums">{formatCount(figures.openOffers)}</span>
              </span>
              <span className="mt-1 block h-1.5 rounded-full bg-surface-hover" aria-hidden>
                <span
                  className="block h-1.5 rounded-full bg-chart"
                  style={{ width: `${largest > 0 ? Math.max((figures.openOffers / largest) * 100, 1) : 0}%` }}
                />
              </span>
              <span className="mt-1 block text-[11px] text-faint">
                +{formatCount(figures.newOffers)} depuis la veille
                {figures.age.median !== null ? ` · âge médian ${formatDays(figures.age.median)}` : ''}
              </span>
            </span>
            <span className="w-28 shrink-0 text-right text-sm">
              <SalaryValue salary={figures.salary} compact />
            </span>
          </>
        );
        return (
          <li key={departement.departementCode}>
            {departement.departementCode !== UNKNOWN_DEPARTEMENT ? (
              <Link
                href={href(departement.departementCode)}
                className="flex items-center gap-3 py-2.5 px-1 rounded-lg hover:bg-surface-hover transition-colors"
              >
                {content}
                <LinkPending className="size-4 text-accent" />
              </Link>
            ) : (
              <div className="flex items-center gap-3 py-2.5 px-1">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
