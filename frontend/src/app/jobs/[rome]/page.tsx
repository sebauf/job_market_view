import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ContractBars } from '@/components/ContractBars';
import { DailyFiguresGrid } from '@/components/DailyFigures';
import { DailyTrendChart } from '@/components/DailyTrendChart';
import { DepartementList } from '@/components/DepartementList';
import { HiringCompaniesSection } from '@/components/HiringCompaniesSection';
import { JobAccessSection } from '@/components/JobAccessSection';
import { JobBridgesSection } from '@/components/JobBridgesSection';
import { JobProfileSection } from '@/components/JobProfileSection';
import { JobSheetSection } from '@/components/JobSheetSection';
import { JobseekersSection } from '@/components/JobseekersSection';
import { MarketHistoryChart } from '@/components/MarketHistoryChart';
import { RegionList } from '@/components/RegionList';
import { SalaryTrendChart } from '@/components/SalaryTrendChart';
import { salaryText, sampleText } from '@/components/SalaryValue';
import { Section } from '@/components/Section';
import { SourceNote } from '@/components/SourceNote';
import { StatCard } from '@/components/StatCard';
import {
  getDailyHistory,
  getDailySnapshot,
  getDepartements,
  getJobBridges,
  getJobProfile,
  getJobSheet,
  getJobseekers,
  getMarketHistory,
  getHiringCompanies,
  getJobAccess,
  getOverview,
  getRegions,
  getSalaryTrend,
} from '@/lib/api';
import { formatCount, formatDay } from '@/lib/format';
import { parseRome } from '@/lib/search-params';
import { LinkPending } from '@/components/LinkPending';

/**
 * Fiche d'un métier ROME : volume, salaire, ce qu'est le métier (ROME 4.0),
 * ce que demandent ses offres, métiers proches (passerelles),
 * contrats, régions, photographie du jour et évolution, offres et demandeurs
 * selon France Travail et leur évolution depuis 2021, marché caché (La
 * Bonne Boite), chances de retour à l'emploi, puis détail par département.
 */
export default async function JobPage({ params }: { params: Promise<{ rome: string }> }) {
  const rome = parseRome((await params).rome);
  if (rome === null) notFound();

  const [overview, trend, regions, daily, history, departements, jobSheet, jobseekers, profile, bridges, marketHistory, hiring, jobAccess] = await Promise.all([
    getOverview({ rome }),
    getSalaryTrend({ rome }),
    getRegions({ rome }),
    getDailySnapshot({ rome }),
    getDailyHistory({ rome }),
    getDepartements({ rome }),
    getJobSheet(rome),
    getJobseekers(rome),
    getJobProfile(rome),
    getJobBridges(rome),
    getMarketHistory(rome),
    getHiringCompanies(rome),
    getJobAccess(rome),
  ]);
  const days = overview.recentWindowDays;

  return (
    <main className="max-w-5xl mx-auto px-4 py-5 space-y-4">
      <div>
        <p className="text-xs text-faint">Métier {rome}</p>
        <h1 className="text-xl font-bold leading-snug">{overview.romeLabel ?? rome}</h1>
        <Link href={`/offers?rome=${rome}`} className="mt-1 inline-flex items-center gap-1.5 text-sm text-accent hover:underline">
          Voir les {formatCount(overview.openOffers)} offres ouvertes →
          <LinkPending className="size-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard value={formatCount(overview.openOffers)} label="offres ouvertes" />
        <StatCard value={`+${formatCount(overview.newOffers)}`} label={`publiées en ${days} jours`} />
        <StatCard value={formatCount(overview.closedOffers)} label={`fermées en ${days} jours`} />
        <StatCard value={salaryText(overview.salary)} label="salaire médian brut annuel" hint={sampleText(overview.salary)} />
      </div>

      {jobSheet.sheet !== null && (
        <Section title="Le métier" subtitle="Selon le répertoire des métiers de France Travail (ROME 4.0)">
          <JobSheetSection sheet={jobSheet.sheet} />
        </Section>
      )}

      <Section
        title="Ce que demandent les offres"
        subtitle="Compétences, qualités, permis, langues, expérience et horaires cités par les offres ouvertes"
      >
        <JobProfileSection profile={profile} />
      </Section>

      <Section
        title="Et si je changeais de métier ?"
        subtitle="Métiers proches par les compétences, avec leurs offres, leur salaire et leurs demandeurs par offre"
      >
        <JobBridgesSection bridges={bridges} href={(code) => `/jobs/${code}`} />
      </Section>

      <Section title="Évolution du salaire médian" subtitle="Brut annuel équivalent temps plein, par mois de publication">
        <SalaryTrendChart points={trend.points} />
      </Section>

      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Types de contrat" subtitle="Part des offres ouvertes">
          <ContractBars contracts={overview.contracts} />
        </Section>
        <Section title="Où ce métier recrute" subtitle="Offres ouvertes et salaire médian par région">
          <RegionList regions={regions.regions} offersHref={(code) => `/offers?rome=${rome}&region=${code}`} />
        </Section>
      </div>

      {daily.figures && daily.date !== null && (
        <Section
          title={`Photographie du ${formatDay(daily.date)}`}
          subtitle="Ancienneté des offres et dispersion des salaires ; nouvelles et fermées depuis la veille"
        >
          <DailyFiguresGrid figures={daily.figures} scanComplete={daily.scanComplete} />
        </Section>
      )}

      <Section title="Évolution jour par jour" subtitle={`${history.days} derniers jours de collecte`}>
        <DailyTrendChart points={history.points} />
      </Section>

      <Section
        title="Offres et demandeurs d’emploi"
        subtitle="Selon France Travail, au dernier trimestre publié : combien de demandeurs pour une offre, par département"
      >
        <JobseekersSection breakdown={jobseekers} />
      </Section>

      <Section title="Le marché depuis 2021" subtitle="Selon France Travail : offres et demandeurs d’emploi, trimestre par trimestre">
        <MarketHistoryChart history={marketHistory} scopeLabel="Somme des départements où nos offres ont vu ce métier" />
      </Section>

      <Section title="Le marché caché" subtitle="Entreprises susceptibles de recruter sans forcément publier d’offre, selon La Bonne Boite">
        <HiringCompaniesSection view={hiring} />
      </Section>

      <Section title="Chances de retour à l’emploi" subtitle="Demandeurs d’emploi de ce métier revenus à l’emploi dans les 6 mois, selon France Travail">
        <JobAccessSection view={jobAccess} />
      </Section>

      <Section title="Par département" subtitle="Offres ouvertes ; touchez un département pour ce métier sur place">
        <DepartementList
          departements={departements.departements}
          href={(code) => `/departements/${code}?rome=${rome}`}
        />
      </Section>

      <SourceNote dataAsOf={overview.dataAsOf} />
    </main>
  );
}
