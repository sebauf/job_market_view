import { formatDate } from '@/lib/format';

/** Page de l'API sur francetravail.io : le lien demandé par les conditions de réutilisation. */
export const SOURCE_URL = 'https://francetravail.io/data/api/offres-emploi';

/**
 * Mention de la source, sur chaque écran (CLAUDE.md, « Réutilisation ») :
 * France Travail, la date des données et un lien.
 */
export function SourceNote({ dataAsOf }: { dataAsOf: string | null }) {
  return (
    <p className="mt-10 text-xs text-faint leading-relaxed">
      Source :{' '}
      <a href={SOURCE_URL} className="underline hover:text-muted" target="_blank" rel="noopener noreferrer">
        France Travail, API Offres d’emploi
      </a>
      {dataAsOf !== null ? ` — données du ${formatDate(dataAsOf)}.` : ' — aucune collecte complète pour l’instant.'}
    </p>
  );
}
