import type { JobAccess, JobAccessDepartement } from '@/lib/api';
import { formatCount } from '@/lib/format';

/** Page de l'API sur data.gouv.fr : le lien demandé par la réutilisation. */
export const JOB_ACCESS_SOURCE_URL = 'https://www.data.gouv.fr/dataservices/api-acces-a-lemploi-des-demandeurs-demploi';

/** Départements affichés avant « voir tout ». */
export const VISIBLE_DEPARTEMENTS = 10;

/** 42,9 → « 43 % » ; « — » quand le taux n'est pas publié. */
export function rateText(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate).toLocaleString('fr-FR')} %`;
}

/**
 * Chances de retour à l'emploi : part des demandeurs d'emploi (A, B) qui
 * recherchent ce métier et ont retrouvé un emploi dans les 6 mois, selon
 * France Travail. Avec `departement`, la seule ligne de ce département.
 */
export function JobAccessSection({ view, departement = null }: { view: JobAccess; departement?: string | null }) {
  if (view.period === null) {
    return <p className="text-sm text-muted">Données de France Travail pas encore collectées pour ce métier.</p>;
  }
  const rows = departement === null ? view.departements : view.departements.filter((row) => row.departementCode === departement);
  const main = view.durations.find((duration) => duration.code === view.mainDuration) ?? null;
  const others = view.durations.filter((duration) => duration.code !== view.mainDuration);

  return (
    <div className="space-y-3 text-sm">
      {departement === null ? (
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3">
          {main && <Figure value={rateText(main.rate)} label={`${main.label}, dans les 6 mois`} />}
          {others.map((duration) => (
            <Figure key={duration.code} value={rateText(duration.rate)} label={duration.label} />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="text-muted">Pas de données pour ce métier dans ce département.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 text-center">
          <Figure value={rateText(rows[0].rate)} label="retrouvent un emploi de plus d’un mois en 6 mois" />
          <Figure value={rows[0].count === null ? '—' : formatCount(rows[0].count)} label="demandeurs revenus à l’emploi" />
        </div>
      )}
      {departement === null && rows.length > 0 && <DepartementTable rows={rows} />}
      <p className="text-xs text-faint leading-relaxed">
        Demandeurs d’emploi de catégorie A ou B recherchant ce métier, revenus à l’emploi dans les 6 mois ; taux
        masqué sous {view.minCohort} demandeurs estimés ; total pondéré sur les départements collectés. Source :{' '}
        <a href={JOB_ACCESS_SOURCE_URL} className="underline hover:text-muted" target="_blank" rel="noopener noreferrer">
          France Travail, API Accès à l’emploi des demandeurs d’emploi
        </a>
        {view.periodLabel !== null && `, ${view.periodLabel}`}.
      </p>
    </div>
  );
}

function DepartementTable({ rows }: { rows: JobAccessDepartement[] }) {
  const visible = rows.slice(0, VISIBLE_DEPARTEMENTS);
  const hidden = rows.slice(VISIBLE_DEPARTEMENTS);
  return (
    <>
      <Table rows={visible} />
      {hidden.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs text-accent">
            {hidden.length} autre{hidden.length > 1 ? 's' : ''} département{hidden.length > 1 ? 's' : ''}
          </summary>
          <Table rows={hidden} />
        </details>
      )}
    </>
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

function Table({ rows }: { rows: JobAccessDepartement[] }) {
  return (
    <table className="mt-1 w-full text-left tabular-nums">
      <thead className="text-[11px] text-faint">
        <tr>
          <th className="font-normal py-1">Département</th>
          <th className="font-normal py-1 text-right">Retours à l’emploi</th>
          <th className="font-normal py-1 text-right">Taux (6 mois)</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.departementCode} className="border-t border-border-subtle">
            <td className="py-1">{row.departementName}</td>
            <td className="py-1 text-right">{row.count === null ? '—' : formatCount(row.count)}</td>
            <td className="py-1 text-right">{rateText(row.rate)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
