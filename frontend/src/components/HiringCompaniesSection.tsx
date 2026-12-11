import type { HiringCompanies, HiringCompaniesDepartement } from '@/lib/api';
import { formatCount, formatDay } from '@/lib/format';

/** Page de l'API sur francetravail.io : le lien demandé par la réutilisation. */
export const HIRING_COMPANIES_SOURCE_URL = 'https://francetravail.io/data/api/la-bonne-boite';

/** Départements affichés avant « voir tout ». */
export const VISIBLE_DEPARTEMENTS = 10;

/**
 * Le marché caché : entreprises que La Bonne Boite juge susceptibles de
 * recruter dans les 6 mois, à côté des employeurs qui publient une offre chez
 * nous. Les deux nombres ne s'emboîtent pas (nos offres ne portent pas de
 * SIRET) : l'écart dit l'ampleur de la candidature spontanée possible, pas
 * une liste d'entreprises sans offre. Avec `departement`, la seule ligne de
 * ce département.
 */
export function HiringCompaniesSection({ view, departement = null }: { view: HiringCompanies; departement?: string | null }) {
  const rows = departement === null ? view.departements : view.departements.filter((row) => row.departementCode === departement);
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted">
        Pas encore relevé ici : La Bonne Boite n’est interrogée que là où le métier compte au moins {view.minOpenOffers}{' '}
        offres ouvertes, un département par mois.
      </p>
    );
  }
  const visible = rows.slice(0, VISIBLE_DEPARTEMENTS);
  const hidden = rows.slice(VISIBLE_DEPARTEMENTS);
  const fetchedOn = departement === null ? view.fetchedOn : rows[0].fetchedOn;

  return (
    <div className="space-y-3 text-sm">
      {departement === null ? (
        <p className="text-foreground">
          <span className="text-lg font-semibold tabular-nums">{formatCount(view.totalCompanies)}</span> entreprises
          susceptibles de recruter dans les 6 mois, sur {rows.length} département{rows.length > 1 ? 's' : ''} relevé
          {rows.length > 1 ? 's' : ''}.
        </p>
      ) : (
        <CoupleSummary row={rows[0]} />
      )}
      {departement === null && (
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
      )}
      <p className="text-xs text-faint leading-relaxed">
        Entreprises à fort potentiel d’embauche selon La Bonne Boite ; employeurs : entreprises distinctes qui publient
        une offre ouverte chez nous, agences d’intérim et de placement exclues, offres sans nom d’entreprise non
        comptées. Les deux ensembles ne se recoupent pas forcément : nos offres ne donnent pas le SIRET. Relevé des
        départements d’au moins {view.minOpenOffers} offres ouvertes. Source :{' '}
        <a href={HIRING_COMPANIES_SOURCE_URL} className="underline hover:text-muted" target="_blank" rel="noopener noreferrer">
          France Travail, API La Bonne Boite
        </a>
        {fetchedOn !== null && `, relevé du ${formatDay(fetchedOn)}`}.
      </p>
    </div>
  );
}

function CoupleSummary({ row }: { row: HiringCompaniesDepartement }) {
  return (
    <div className="grid grid-cols-2 gap-2 text-center">
      <Figure value={formatCount(row.companies)} label="entreprises susceptibles de recruter (6 mois)" />
      <Figure value={formatCount(row.publishers)} label="employeurs qui publient une offre" />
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

function Table({ rows }: { rows: HiringCompaniesDepartement[] }) {
  return (
    <table className="mt-1 w-full text-left tabular-nums">
      <thead className="text-[11px] text-faint">
        <tr>
          <th className="font-normal py-1">Département</th>
          <th className="font-normal py-1 text-right">Entreprises (6 mois)</th>
          <th className="font-normal py-1 text-right">Employeurs qui publient</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.departementCode} className="border-t border-border-subtle">
            <td className="py-1">{row.departementName ?? row.departementCode}</td>
            <td className="py-1 text-right">{formatCount(row.companies)}</td>
            <td className="py-1 text-right">{formatCount(row.publishers)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
