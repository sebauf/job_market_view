import { DailyFiguresGrid } from '@/components/DailyFigures';
import { DepartementList } from '@/components/DepartementList';
import { Section } from '@/components/Section';
import { SourceNote } from '@/components/SourceNote';
import { getDailySnapshot, getDepartements } from '@/lib/api';
import { formatDay } from '@/lib/format';

/** Départements classés par offres ouvertes, tous métiers, d'après la photographie du jour. */
export default async function DepartementsPage() {
  const [breakdown, national] = await Promise.all([getDepartements(), getDailySnapshot()]);

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <div>
        <h1 className="text-xl font-bold">Départements</h1>
        <p className="text-sm text-muted">
          {breakdown.date !== null
            ? `Photographie du ${formatDay(breakdown.date)}, tous métiers ; touchez un département pour sa fiche`
            : 'Aucune photographie pour l’instant : la première sera prise après la prochaine collecte de nuit.'}
        </p>
      </div>
      {national.figures && (
        <Section title="France entière" subtitle="Nouvelles et fermées : depuis la photographie précédente">
          <DailyFiguresGrid figures={national.figures} scanComplete={national.scanComplete} />
        </Section>
      )}
      <Section title="Par département" subtitle="Offres ouvertes ; salaire médian brut annuel, équivalent temps plein, à droite">
        <DepartementList departements={breakdown.departements} href={(code) => `/departements/${code}`} />
      </Section>
      <SourceNote dataAsOf={national.asOf} />
    </main>
  );
}
