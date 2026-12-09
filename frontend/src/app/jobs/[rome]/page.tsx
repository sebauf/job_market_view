import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ContractBars } from '@/components/ContractBars';
import { RegionList } from '@/components/RegionList';
import { SalaryTrendChart } from '@/components/SalaryTrendChart';
import { salaryText, sampleText } from '@/components/SalaryValue';
import { Section } from '@/components/Section';
import { SourceNote } from '@/components/SourceNote';
import { StatCard } from '@/components/StatCard';
import { getOverview, getRegions, getSalaryTrend } from '@/lib/api';
import { formatCount } from '@/lib/format';
import { parseRome } from '@/lib/search-params';

/** Fiche d'un métier ROME : volume, salaire, contrats, régions. */
export default async function JobPage({ params }: { params: Promise<{ rome: string }> }) {
  const rome = parseRome((await params).rome);
  if (rome === null) notFound();

  const [overview, trend, regions] = await Promise.all([
    getOverview({ rome }),
    getSalaryTrend({ rome }),
    getRegions({ rome }),
  ]);
  const days = overview.recentWindowDays;

  return (
    <main className="max-w-5xl mx-auto px-4 py-5 space-y-4">
      <div>
        <p className="text-xs text-faint">Métier {rome}</p>
        <h1 className="text-xl font-bold leading-snug">{overview.romeLabel ?? rome}</h1>
        <Link href={`/offers?rome=${rome}`} className="mt-1 inline-block text-sm text-accent hover:underline">
          Voir les {formatCount(overview.openOffers)} offres ouvertes →
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard value={formatCount(overview.openOffers)} label="offres ouvertes" />
        <StatCard value={`+${formatCount(overview.newOffers)}`} label={`publiées en ${days} jours`} />
        <StatCard value={formatCount(overview.closedOffers)} label={`fermées en ${days} jours`} />
        <StatCard value={salaryText(overview.salary)} label="salaire médian brut annuel" hint={sampleText(overview.salary)} />
      </div>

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

      <SourceNote dataAsOf={overview.dataAsOf} />
    </main>
  );
}
