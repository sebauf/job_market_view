import Link from 'next/link';
import type { RegionRow } from '@/lib/api';
import { formatCount } from '@/lib/format';
import { SalaryValue } from './SalaryValue';
import { LinkPending } from './LinkPending';

/**
 * Régions par offres ouvertes. La barre donne l'ordre de grandeur relatif
 * (une seule teinte) ; le nombre exact est écrit à côté.
 * `offersHref` : où mène une région (offres filtrées, éventuellement sur un métier).
 */
export function RegionList({ regions, offersHref }: { regions: RegionRow[]; offersHref: (code: string) => string }) {
  if (regions.length === 0) return <p className="text-sm text-muted">Aucune offre ouverte.</p>;
  const largest = Math.max(...regions.map((r) => r.openOffers));

  return (
    <ul className="divide-y divide-border-subtle">
      {regions.map((region) => {
        const content = (
          <>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 font-medium text-foreground truncate">{region.regionName}</span>
                <span className="shrink-0 text-muted tabular-nums">{formatCount(region.openOffers)}</span>
              </span>
              <span className="mt-1 block h-1.5 rounded-full bg-surface-hover" aria-hidden>
                <span
                  className="block h-1.5 rounded-full bg-chart"
                  style={{ width: `${largest > 0 ? Math.max((region.openOffers / largest) * 100, 1) : 0}%` }}
                />
              </span>
            </span>
            <span className="w-28 shrink-0 text-right text-sm">
              <SalaryValue salary={region.salary} compact />
            </span>
          </>
        );
        return (
          <li key={region.regionCode ?? 'none'}>
            {region.regionCode !== null ? (
              <Link href={offersHref(region.regionCode)} className="flex items-center gap-3 py-2.5 px-1 rounded-lg hover:bg-surface-hover transition-colors">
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
