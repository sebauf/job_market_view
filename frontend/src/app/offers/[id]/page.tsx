import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SourceNote } from '@/components/SourceNote';
import { getOffer } from '@/lib/api';
import { formatCompany, formatDate, formatSalaryRange } from '@/lib/format';
import { LinkPending } from '@/components/LinkPending';

/** Libellés des anomalies de salaire repérées par le pipeline (cf. pipeline/src/refine/salary.py). */
const SALARY_FLAG_LABELS: Record<string, string> = {
  assumed_full_time: 'temps plein supposé, la durée du travail n’étant pas précisée',
  assumed_period: 'montant sans période, lu comme mensuel',
  below_minimum_wage: 'inférieur au SMIC temps plein : sans doute un temps partiel',
  implausibly_high: 'montant invraisemblable, probablement une erreur de saisie',
  min_above_max: 'fourchette incohérente (minimum au-dessus du maximum)',
  period_corrected: 'période corrigée d’après le montant (ex. « mensuel » de 12 € lu comme horaire)',
  range_too_wide: 'fourchette trop large (maximum plus de 3 fois le minimum), écartée des statistiques',
  short_hours: 'moins de 10 h par semaine',
  work_study: 'alternance, payée en pourcentage du SMIC : écartée des statistiques',
};

/** Détail d'une offre, ouverte ou fermée. */
export default async function OfferPage({ params }: { params: Promise<{ id: string }> }) {
  const offer = await getOffer((await params).id);
  if (offer === null) notFound();

  const annual = formatSalaryRange(offer.salary.fullTimeAnnualMin, offer.salary.fullTimeAnnualMax);
  const facts: [string, string | null][] = [
    ['Contrat', offer.contract.detail ?? offer.contract.label],
    ['Durée du travail', offer.workingTime],
    ['Salaire affiché', offer.salary.label],
    ['Équivalent temps plein', annual !== null ? `${annual} brut par an` : null],
    ['Expérience', offer.experience],
    ['Qualification', offer.qualification],
    ['Secteur', offer.sector],
    ['Lieu', [offer.place, offer.regionName].filter((part) => part !== null).join(' · ') || null],
  ];

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <div>
        {offer.status === 'closed' && (
          <p className="mb-2 inline-block rounded-full bg-warn-soft text-warn px-2 py-0.5 text-xs font-medium">
            Offre fermée{offer.closedAt !== null ? ` depuis le ${formatDate(offer.closedAt)}` : ''}
          </p>
        )}
        <h1 className="text-xl font-bold leading-snug">{offer.title}</h1>
        <p className="text-sm text-muted">
          {formatCompany(offer.company, offer.companyVia)}
          {offer.publishedAt !== null ? ` · publiée le ${formatDate(offer.publishedAt)}` : ''}
        </p>
        {offer.romeCode !== null && (
          <Link href={`/jobs/${offer.romeCode}`} className="mt-1 inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
            Métier : {offer.romeLabel ?? offer.romeCode} →
            <LinkPending className="size-3.5" />
          </Link>
        )}
      </div>

      <dl className="bg-surface rounded-2xl border border-border divide-y divide-border-subtle">
        {facts
          .filter((fact): fact is [string, string] => fact[1] !== null)
          .map(([label, value]) => (
            <div key={label} className="flex gap-3 px-4 py-2 text-sm">
              <dt className="w-36 shrink-0 text-muted">{label}</dt>
              <dd className="text-foreground whitespace-pre-line">{value}</dd>
            </div>
          ))}
      </dl>

      {offer.salaryFlags.length > 0 && (
        <ul className="text-xs text-warn space-y-0.5">
          {offer.salaryFlags.map((flag) => (
            <li key={flag}>Salaire : {SALARY_FLAG_LABELS[flag] ?? flag}.</li>
          ))}
        </ul>
      )}

      {offer.description !== null && (
        <section className="bg-surface rounded-2xl border border-border p-4">
          <h2 className="text-base font-semibold">Description</h2>
          <p className="mt-2 text-sm text-foreground whitespace-pre-line leading-relaxed">{offer.description}</p>
        </section>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        {offer.offerUrl !== null && (
          <a
            href={offer.offerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl bg-accent px-4 py-2.5 text-center text-sm font-semibold text-on-accent hover:bg-accent-hover"
          >
            {offer.source.code === 'choisir_le_service_public'
              ? `Rechercher l’offre sur ${offer.source.name}`
              : `Voir et postuler sur ${offer.source.name}`}
          </a>
        )}
        {offer.partnerUrl !== null && (
          <a
            href={offer.partnerUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="rounded-xl border border-border px-4 py-2.5 text-center text-sm font-medium hover:bg-surface-hover"
          >
            Site d’origine de l’offre
          </a>
        )}
      </div>

      <p className="text-xs text-faint">
        Vue par la collecte du {formatDate(offer.firstSeenAt)} au {formatDate(offer.lastSeenAt)}.
      </p>
      <SourceNote dataAsOf={offer.lastSeenAt} sources={[offer.source.code]} />
    </main>
  );
}
