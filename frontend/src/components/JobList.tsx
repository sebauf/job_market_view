import Link from 'next/link';
import type { TopJob } from '@/lib/api';
import { formatCount } from '@/lib/format';
import { SalaryValue } from './SalaryValue';
import { LinkPending } from './LinkPending';

/** Métiers qui recrutent, classés : chaque ligne mène à la fiche du métier. */
export function JobList({ jobs, recentWindowDays }: { jobs: TopJob[]; recentWindowDays: number }) {
  if (jobs.length === 0) return <p className="text-sm text-muted">Aucun métier pour ce périmètre.</p>;
  return (
    <ol className="divide-y divide-border-subtle">
      {jobs.map((job, index) => (
        <li key={job.romeCode}>
          <Link href={`/jobs/${job.romeCode}`} className="flex items-center gap-3 py-2.5 hover:bg-surface-hover rounded-lg px-1 transition-colors">
            <span className="w-6 shrink-0 text-right text-xs text-faint tabular-nums">{index + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-foreground truncate">{job.romeLabel ?? job.romeCode}</span>
              <span className="block text-[11px] text-faint">
                {formatCount(job.openOffers)} offres · +{formatCount(job.newOffers)} en {recentWindowDays} j
              </span>
            </span>
            <span className="shrink-0 text-right text-sm">
              <SalaryValue salary={job.salary} compact />
            </span>
            <LinkPending className="size-4 text-accent" />
          </Link>
        </li>
      ))}
    </ol>
  );
}
