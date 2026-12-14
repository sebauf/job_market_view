import Link from 'next/link';
import type { DailyJob } from '@/lib/api';
import { formatCount, formatDays } from '@/lib/format';
import { SalaryValue } from './SalaryValue';
import { LinkPending } from './LinkPending';

const UNKNOWN_ROME = 'unknown';

/**
 * Métiers d'un département, classés par offres ouvertes ; chaque ligne mène
 * au croisement métier × département (`href`), sauf la case sans code ROME.
 */
export function DailyJobList({ jobs, href }: { jobs: DailyJob[]; href: (romeCode: string) => string }) {
  if (jobs.length === 0) return <p className="text-sm text-muted">Aucun métier pour ce périmètre.</p>;
  return (
    <ol className="divide-y divide-border-subtle">
      {jobs.map((job, index) => {
        const content = (
          <>
            <span className="w-6 shrink-0 text-right text-xs text-faint tabular-nums">{index + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-foreground truncate">{job.romeLabel ?? job.romeCode}</span>
              <span className="block text-[11px] text-faint">
                {formatCount(job.figures.openOffers)} offres · +{formatCount(job.figures.newOffers)} depuis la veille
                {job.figures.age.median !== null ? ` · âge médian ${formatDays(job.figures.age.median)}` : ''}
              </span>
            </span>
            <span className="shrink-0 text-right text-sm">
              <SalaryValue salary={job.figures.salary} compact />
            </span>
          </>
        );
        return (
          <li key={job.romeCode}>
            {job.romeCode !== UNKNOWN_ROME ? (
              <Link href={href(job.romeCode)} className="flex items-center gap-3 py-2.5 hover:bg-surface-hover rounded-lg px-1 transition-colors">
                {content}
                <LinkPending className="size-4 text-accent" />
              </Link>
            ) : (
              <div className="flex items-center gap-3 py-2.5 px-1">{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
