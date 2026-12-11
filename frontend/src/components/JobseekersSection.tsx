import type { JobseekersBreakdown, JobseekersFigures } from '@/lib/api';
import { formatCount } from '@/lib/format';

/** Page de l'API sur data.gouv.fr : le lien demandé par la réutilisation. */
export const MARKET_SOURCE_URL = 'https://www.data.gouv.fr/dataservices/api-marche-du-travail';

/** Départements affichés avant « voir tout ». */
export const VISIBLE_DEPARTEMENTS = 10;

/** `9,3` demandeurs par offre ; « — » quand le ratio n'est pas publié. */
export function ratioText(value: number | null): string {
  if (value === null) return '—';
  return value.toLocaleString('fr-FR', { maximumFractionDigits: value < 10 ? 1 : 0 });
}

/**
 * Offres et demandeurs d'emploi du métier selon France Travail, par
 * département : le ratio « demandeurs par offre » dit où le métier manque de
 * candidats (ratio bas) ou d'offres (ratio haut). Les effectifs sont arrondis
 * à la dizaine par France Travail.
 */
export function JobseekersSection({ breakdown }: { breakdown: JobseekersBreakdown }) {
  if (breakdown.total === null || breakdown.period === null) {
    return <p className="text-sm text-muted">Données de France Travail pas encore collectées pour ce métier.</p>;
  }
  const visible = breakdown.departements.slice(0, VISIBLE_DEPARTEMENTS);
  const hidden = breakdown.departements.slice(VISIBLE_DEPARTEMENTS);

  return (
    <div className="space-y-3 text-sm">
      <Summary figures={breakdown.total} />
      <Table rows={visible} />
      {hidden.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs text-accent">
            {hidden.length} autre{hidden.length > 1 ? 's' : ''} département{hidden.length > 1 ? 's' : ''}
          </summary>
          <Table rows={hidden} />
        </details>
      )}
      <p className="text-xs text-faint leading-relaxed">
        Offres enregistrées dans le trimestre, toutes sources (France Travail et partenaires) ; demandeurs en
        catégories A, B, C en fin de trimestre ; effectifs arrondis à la dizaine, ratio masqué sous{' '}
        {breakdown.minOffersForRatio} offres. Total sur les départements où nos offres ont vu ce métier. Source :{' '}
        <a href={MARKET_SOURCE_URL} className="underline hover:text-muted" target="_blank" rel="noopener noreferrer">
          France Travail, API Marché du travail
        </a>
        , {breakdown.periodLabel}.
      </p>
    </div>
  );
}

function Summary({ figures }: { figures: JobseekersFigures }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      <Figure value={formatCount(figures.offersAll)} label="offres du trimestre" />
      <Figure value={formatCount(figures.jobseekersAbc)} label="demandeurs (A, B, C)" />
      <Figure value={ratioText(figures.jobseekersPerOffer)} label="demandeurs par offre" />
    </div>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl bg-surface-hover px-2 py-2">
      <p className="text-lg font-semibold tabular-nums text-foreground">{value}</p>
      <p className="text-[11px] text-muted">{label}</p>
    </div>
  );
}

function Table({ rows }: { rows: JobseekersBreakdown['departements'] }) {
  return (
    <table className="mt-1 w-full text-left">
      <thead className="text-[11px] text-faint">
        <tr>
          <th className="font-normal py-1">Département</th>
          <th className="font-normal py-1 text-right">Offres</th>
          <th className="font-normal py-1 text-right">Demandeurs</th>
          <th className="font-normal py-1 text-right">Par offre</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border-subtle">
        {rows.map((row) => (
          <tr key={row.departementCode}>
            <td className="py-1.5 pr-2">
              <span className="text-faint tabular-nums mr-1.5">{row.departementCode}</span>
              {row.departementName}
            </td>
            <td className="py-1.5 text-right tabular-nums text-muted">{formatCount(row.offersAll)}</td>
            <td className="py-1.5 text-right tabular-nums text-muted">{formatCount(row.jobseekersAbc)}</td>
            <td className="py-1.5 text-right tabular-nums font-medium text-foreground">{ratioText(row.jobseekersPerOffer)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
