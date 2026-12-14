import Link from 'next/link';
import { ContractBars } from '@/components/ContractBars';
import { JobList } from '@/components/JobList';
import { SalaryTrendChart } from '@/components/SalaryTrendChart';
import { salaryText, sampleText } from '@/components/SalaryValue';
import { ScopeSelect } from '@/components/ScopeSelect';
import { Section } from '@/components/Section';
import { SourceNote } from '@/components/SourceNote';
import { StatCard } from '@/components/StatCard';
import { getFilters, getOverview, getSalaryTrend, getTopJobs } from '@/lib/api';
import { formatCount } from '@/lib/format';
import { parseRegion, type RawSearchParams } from '@/lib/search-params';
import { LinkPending } from '@/components/LinkPending';

/** Métiers montrés sur l'accueil ; le classement complet est sur /jobs. */
const HOME_TOP_JOBS = 5;

/** Accueil : le marché en un coup d'œil, France entière ou une région. */
export default async function HomePage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const region = parseRegion((await searchParams).region);
  const [overview, trend, jobs, filters] = await Promise.all([
    getOverview({ region }),
    getSalaryTrend({ region }),
    getTopJobs({ region, limit: HOME_TOP_JOBS }),
    getFilters(),
  ]);
  const regionName = filters.regions.find((r) => r.code === region)?.name ?? null;
  const days = overview.recentWindowDays;

  return (
    <main className="max-w-5xl mx-auto px-4 py-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold">Le marché en ce moment</h1>
          <p className="text-sm text-muted">{regionName ?? 'France entière'}, tous métiers</p>
        </div>
        <ScopeSelect regions={filters.regions} value={region} />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard value={formatCount(overview.openOffers)} label="offres ouvertes" />
        <StatCard value={`+${formatCount(overview.newOffers)}`} label={`publiées en ${days} jours`} />
        <StatCard value={formatCount(overview.closedOffers)} label={`fermées en ${days} jours`} hint="pourvues ou retirées" />
        <StatCard value={salaryText(overview.salary)} label="salaire médian brut annuel" hint={sampleText(overview.salary)} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Métiers qui recrutent" subtitle="Par offres ouvertes ; salaire médian à droite">
          <JobList jobs={jobs.jobs} recentWindowDays={jobs.recentWindowDays} />
          <Link href={region ? `/jobs?region=${region}` : '/jobs'} className="mt-2 inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
            Tous les métiers →
            <LinkPending className="size-3.5" />
          </Link>
        </Section>
        <Section title="Types de contrat" subtitle="Part des offres ouvertes">
          <ContractBars contracts={overview.contracts} />
        </Section>
      </div>

      <Section
        title="Évolution du salaire médian"
        subtitle="Brut annuel équivalent temps plein, par mois de publication de l’offre"
      >
        <SalaryTrendChart points={trend.points} />
      </Section>

      <SourceNote dataAsOf={overview.dataAsOf} />
    </main>
  );
}
