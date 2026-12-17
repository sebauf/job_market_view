import Link from 'next/link';
import type { OfferSummary } from '@/lib/api';
import { formatCompany, formatSalaryRange, formatShortDate } from '@/lib/format';
import { FRANCE_TRAVAIL } from '@/lib/offer-sources';
import { LinkPending } from './LinkPending';

/**
 * Une offre dans une liste : de quoi décider d'ouvrir le détail, sur un écran de téléphone.
 *
 * Toute la carte ouvre le détail : le lien de l'intitulé s'étend sur elle
 * (`after:inset-0`). La source d'une offre qui ne vient pas de France Travail
 * est un **second lien**, vers son site : Adzuna demande que chaque annonce
 * reprise porte son nom lié à son site. Deux liens ne pouvant s'imbriquer,
 * celui-ci passe au-dessus du premier (`relative z-10`).
 */
export function OfferCard({ offer }: { offer: OfferSummary }) {
  const annual = formatSalaryRange(offer.salary.fullTimeAnnualMin, offer.salary.fullTimeAnnualMax);
  const otherSource = offer.source.code !== FRANCE_TRAVAIL;
  return (
    <li className="relative bg-surface rounded-2xl border border-border px-4 py-3 hover:border-ghost hover:bg-surface-hover transition-colors">
      <Link
        href={`/offers/${encodeURIComponent(offer.id)}`}
        className="flex items-start justify-between gap-2 font-semibold text-foreground leading-snug after:absolute after:inset-0 after:rounded-2xl"
      >
        {offer.title}
        <LinkPending className="mt-0.5 size-4 text-accent" />
      </Link>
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
        {otherSource &&
          (offer.source.siteUrl !== null ? (
            <a
              href={offer.source.siteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="relative z-10 rounded-full border border-border px-2 py-0.5 font-medium text-muted hover:text-foreground hover:border-ghost"
            >
              {offer.source.name}
            </a>
          ) : (
            <span className="rounded-full border border-border px-2 py-0.5 font-medium text-muted">{offer.source.name}</span>
          ))}
        {offer.publishedAt !== null && (
          <span className="ml-auto text-faint">publiée le {formatShortDate(offer.publishedAt)}</span>
        )}
      </div>
    </li>
  );
}
