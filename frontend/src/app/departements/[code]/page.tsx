import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DailyFiguresGrid } from '@/components/DailyFigures';
import { DailyJobList } from '@/components/DailyJobList';
import { DailyTrendChart } from '@/components/DailyTrendChart';
import { HiringCompaniesSection } from '@/components/HiringCompaniesSection';
import { JobAccessSection } from '@/components/JobAccessSection';
import { JobBridgesSection } from '@/components/JobBridgesSection';
import { MarketHistoryChart } from '@/components/MarketHistoryChart';
import { Section } from '@/components/Section';
import { SourceNote } from '@/components/SourceNote';
import { getDailyHistory, getDailyJobs, getDailySnapshot, getHiringCompanies, getJobAccess, getJobBridges, getMarketHistory } from '@/lib/api';
import { formatCount, formatDay } from '@/lib/format';
import { parseDepartement, parseRome, type RawSearchParams } from '@/lib/search-params';
import { LinkPending } from '@/components/LinkPending';

/** Métiers listés sur la fiche d'un département. */
const DEPARTEMENT_TOP_JOBS = 30;

/**
 * Fiche d'un département : chiffres du jour, évolution, métiers qui y
 * recrutent. Avec `?rome=`, la même fiche pour un seul métier (croisement
 * métier × département), sans la liste des métiers mais avec les métiers
 * proches (passerelles) chiffrés dans le département.
 */
export default async function DepartementPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const departement = parseDepartement((await params).code);
  if (departement === null) notFound();
  const rome = parseRome((await searchParams).rome);

  const [snapshot, history, jobs, bridges, marketHistory, hiring, jobAccess] = await Promise.all([
    getDailySnapshot({ rome, departement }),
    getDailyHistory({ rome, departement }),
    rome === null ? getDailyJobs({ departement, limit: DEPARTEMENT_TOP_JOBS }) : Promise.resolve(null),
    rome !== null ? getJobBridges(rome, departement) : Promise.resolve(null),
    rome !== null ? getMarketHistory(rome, departement) : Promise.resolve(null),
    rome !== null ? getHiringCompanies(rome) : Promise.resolve(null),
    rome !== null ? getJobAccess(rome) : Promise.resolve(null),
  ]);
  const name = snapshot.departementName ?? `Département ${departement}`;

  return (
    <main className="max-w-5xl mx-auto px-4 py-5 space-y-4">
      <div>
        <p className="text-xs text-faint">
          Département {departement}
          {snapshot.date !== null ? ` · photographie du ${formatDay(snapshot.date)}` : ''}
        </p>
        <h1 className="text-xl font-bold leading-snug">
          {rome !== null ? `${snapshot.romeLabel ?? rome} · ${name}` : name}
        </h1>
        {rome !== null ? (
          <div className="mt-1 flex flex-wrap gap-x-4 text-sm">
            <Link href={`/jobs/${rome}`} className="inline-flex items-center gap-1.5 text-accent hover:underline">
              Fiche du métier →
              <LinkPending className="size-3.5" />
            </Link>
            <Link href={`/departements/${departement}`} className="inline-flex items-center gap-1.5 text-accent hover:underline">
              Tous les métiers du département →
              <LinkPending className="size-3.5" />
            </Link>
          </div>
        ) : (
          <Link href="/departements" className="mt-1 inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
            ← Tous les départements
            <LinkPending className="size-3.5" />
          </Link>
        )}
      </div>

      {snapshot.figures ? (
        <DailyFiguresGrid figures={snapshot.figures} scanComplete={snapshot.scanComplete} />
      ) : (
        <p className="text-sm text-muted">Aucune offre ouverte pour ce périmètre dans la dernière photographie.</p>
      )}

      <Section title="Évolution jour par jour" subtitle={`${history.days} derniers jours de collecte`}>
        <DailyTrendChart points={history.points} />
      </Section>

      {marketHistory && (
        <Section title="Le marché depuis 2021" subtitle="Selon France Travail : offres et demandeurs d’emploi, trimestre par trimestre">
          <MarketHistoryChart history={marketHistory} scopeLabel={name} />
        </Section>
      )}

      {hiring && (
        <Section title="Le marché caché" subtitle="Entreprises susceptibles de recruter sans forcément publier d’offre, selon La Bonne Boite">
          <HiringCompaniesSection view={hiring} departement={departement} />
        </Section>
      )}

      {jobAccess && (
        <Section title="Chances de retour à l’emploi" subtitle="Demandeurs d’emploi de ce métier revenus à l’emploi dans les 6 mois, selon France Travail">
          <JobAccessSection view={jobAccess} departement={departement} />
        </Section>
      )}

      {bridges && (
        <Section
          title="Et si je changeais de métier ?"
          subtitle="Métiers proches par les compétences, chiffres du département"
        >
          <JobBridgesSection bridges={bridges} href={(code) => `/departements/${departement}?rome=${code}`} />
        </Section>
      )}

      {jobs && (
        <Section
          title="Métiers qui recrutent"
          subtitle={`${formatCount(jobs.totalJobs)} métiers ; salaire médian brut annuel, équivalent temps plein, à droite`}
        >
          <DailyJobList jobs={jobs.jobs} href={(code) => `/departements/${departement}?rome=${code}`} />
        </Section>
      )}

      <SourceNote dataAsOf={snapshot.asOf} />
    </main>
  );
}
