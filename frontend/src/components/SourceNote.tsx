import { formatDate } from '@/lib/format';
import { FRANCE_TRAVAIL, OFFER_SOURCES } from '@/lib/offer-sources';

/** Page de l'API sur francetravail.io : le lien demandé par les conditions de réutilisation. */
export const SOURCE_URL = 'https://francetravail.io/data/api/offres-emploi';

/** Libellé du lien de chaque source dans la mention. */
const SOURCE_LABELS: Record<string, string> = {
  [FRANCE_TRAVAIL]: 'France Travail, API Offres d’emploi',
  adzuna: 'Adzuna',
  choisir_le_service_public: 'Choisir le service public (data.gouv.fr)',
};

/**
 * Mention de la source, sur chaque écran (CLAUDE.md, « Réutilisation ») :
 * France Travail, la date des données et un lien. Les écrans qui montrent
 * des offres d'autres sites les citent aussi (`sources`), chacune liée à son
 * site ; les statistiques ne portent que sur France Travail.
 */
export function SourceNote({
  dataAsOf,
  sources = [FRANCE_TRAVAIL],
}: {
  dataAsOf: string | null;
  sources?: readonly string[];
}) {
  const cited = OFFER_SOURCES.filter((source) => sources.includes(source.code));
  return (
    <p className="mt-10 text-xs text-faint leading-relaxed">
      {cited.length > 1 ? 'Sources : ' : 'Source : '}
      {cited.map((source, index) => (
        <span key={source.code}>
          {index > 0 && (index === cited.length - 1 ? ' et ' : ', ')}
          <a href={source.siteUrl} className="underline hover:text-muted" target="_blank" rel="noopener noreferrer">
            {SOURCE_LABELS[source.code] ?? source.name}
          </a>
        </span>
      ))}
      {dataAsOf !== null ? ` — données du ${formatDate(dataAsOf)}.` : ' — aucune collecte complète pour l’instant.'}
    </p>
  );
}
