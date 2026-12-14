import Link from 'next/link';
import type { OfferSummary } from '@/lib/api';
import { formatCompany, formatSalaryRange, formatShortDate } from '@/lib/format';
import { LinkPending } from './LinkPending';

/** Une offre dans une liste : de quoi décider d'ouvrir le détail, sur un écran de téléphone. */
export function OfferCard({ offer }: { offer: OfferSummary }) {
  const annual = formatSalaryRange(offer.salary.fullTimeAnnualMin, offer.salary.fullTimeAnnualMax);
  return (
    <li>
      <Link
        href={`/offers/${encodeURIComponent(offer.id)}`}
        className="block bg-surface rounded-2xl border border-border px-4 py-3 hover:border-ghost hover:bg-surface-hover transition-colors"
      >
        <p className="flex items-start justify-between gap-2 font-semibold text-foreground leading-snug">
          {offer.title}
          <LinkPending className="mt-0.5 size-4 text-accent" />
        </p>
        <p className="mt-0.5 text-sm text-muted truncate">
          {formatCompany(offer.company, offer.companyVia)} · {offer.place ?? 'Lieu non précisé'}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-full bg-accent-soft text-accent px-2 py-0.5 font-medium">{offer.contract.label}</span>
          {annual !== null && (
            <span className="rounded-full bg-surface-hover text-foreground px-2 py-0.5 tabular-nums" title="Brut annuel équivalent temps plein">
              {annual} / an
            </span>
          )}
          {offer.publishedAt !== null && (
            <span className="ml-auto text-faint">publiée le {formatShortDate(offer.publishedAt)}</span>
          )}
        </div>
      </Link>
    </li>
  );
}
