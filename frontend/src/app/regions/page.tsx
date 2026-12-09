import { RegionList } from '@/components/RegionList';
import { Section } from '@/components/Section';
import { SourceNote } from '@/components/SourceNote';
import { getFilters, getRegions } from '@/lib/api';

/** Offres ouvertes et salaire médian par région, tous métiers. */
export default async function RegionsPage() {
  const [breakdown, filters] = await Promise.all([getRegions(), getFilters()]);

  return (
    <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
      <div>
        <h1 className="text-xl font-bold">Régions</h1>
        <p className="text-sm text-muted">Offres ouvertes, tous métiers ; touchez une région pour voir ses offres</p>
      </div>
      <Section title="Par région" subtitle="Salaire médian brut annuel, équivalent temps plein, à droite">
        <RegionList regions={breakdown.regions} offersHref={(code) => `/offers?region=${code}`} />
      </Section>
      <SourceNote dataAsOf={filters.dataAsOf} />
    </main>
  );
}
