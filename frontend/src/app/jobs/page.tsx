import { JobList } from '@/components/JobList';
import { ScopeSelect } from '@/components/ScopeSelect';
import { Section } from '@/components/Section';
import { SourceNote } from '@/components/SourceNote';
import { getFilters, getTopJobs } from '@/lib/api';
import { parseRegion, type RawSearchParams } from '@/lib/search-params';

/** Métiers listés : assez pour faire le tour des métiers qui recrutent, sans liste interminable. */
const JOBS_PAGE_LIMIT = 50;

export default async function JobsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const region = parseRegion((await searchParams).region);
  const [jobs, filters] = await Promise.all([getTopJobs({ region, limit: JOBS_PAGE_LIMIT }), getFilters()]);
  const regionName = filters.regions.find((r) => r.code === region)?.name ?? null;

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold">Métiers qui recrutent</h1>
          <p className="text-sm text-muted">{regionName ?? 'France entière'} · classés par offres ouvertes</p>
        </div>
        <ScopeSelect regions={filters.regions} value={region} />
      </div>
      <Section title={`Les ${jobs.jobs.length} premiers métiers`} subtitle="Salaire médian brut annuel, équivalent temps plein">
        <JobList jobs={jobs.jobs} recentWindowDays={jobs.recentWindowDays} />
      </Section>
      <SourceNote dataAsOf={filters.dataAsOf} />
    </main>
  );
}
