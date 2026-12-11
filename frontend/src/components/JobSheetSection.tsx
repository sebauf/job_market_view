import type { JobSheet } from '@/lib/api';
import { formatDate } from '@/lib/format';

/** Fiche de l'API ROME 4.0 - Métiers (France Travail) sur data.gouv.fr : le lien demandé par la réutilisation. */
export const ROME_SOURCE_URL = 'https://www.data.gouv.fr/fr/dataservices/672cf64aa47b8d4c15d13d58';

/** Compétences affichées avant « voir tout » : assez pour cerner le métier sans noyer l'écran mobile. */
export const VISIBLE_SKILLS = 8;

/**
 * Ce qu'est le métier selon le ROME 4.0 de France Travail, à côté de ce
 * qu'en disent les offres : définition, accès, compétences principales,
 * contextes de travail. Les listes repliables utilisent `<details>` : aucun
 * script, l'écran reste rendu côté serveur.
 */
export function JobSheetSection({ sheet }: { sheet: JobSheet }) {
  const badges = [sheet.executive ? 'Emploi cadre' : null, sheet.regulated ? 'Accès réglementé' : null, ...sheet.transitions].filter(
    (badge): badge is string => badge !== null,
  );
  const visibleSkills = sheet.skills.slice(0, VISIBLE_SKILLS);
  const hiddenSkills = sheet.skills.slice(VISIBLE_SKILLS);

  return (
    <div className="space-y-4 text-sm">
      {badges.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Caractéristiques">
          {badges.map((badge) => (
            <li key={badge} className="rounded-full bg-accent/10 px-2.5 py-0.5 text-xs text-accent">
              {badge}
            </li>
          ))}
        </ul>
      )}

      {sheet.definition !== null && <Paragraphs text={sheet.definition} />}

      {sheet.access !== null && (
        <div>
          <h3 className="font-semibold text-foreground">Accès au métier</h3>
          <Paragraphs text={sheet.access} />
        </div>
      )}

      {sheet.detailed ? (
        <>
          {visibleSkills.length > 0 && (
            <div>
              <h3 className="font-semibold text-foreground">Compétences principales</h3>
              <Chips items={visibleSkills} />
              {hiddenSkills.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-accent">
                    {hiddenSkills.length} autre{hiddenSkills.length > 1 ? 's' : ''}
                  </summary>
                  <Chips items={hiddenSkills} />
                </details>
              )}
            </div>
          )}
          {sheet.workContexts.map((group) => (
            <div key={group.category}>
              <h3 className="font-semibold text-foreground">{group.label}</h3>
              <Chips items={group.items} />
            </div>
          ))}
          {sheet.interests.length > 0 && (
            <div>
              <h3 className="font-semibold text-foreground">Pour qui</h3>
              <Chips items={sheet.interests} />
            </div>
          )}
        </>
      ) : (
        <p className="text-xs text-muted">
          Compétences et contextes de travail : fiche pas encore détaillée, elles s’ajoutent au fil des nuits.
        </p>
      )}

      {sheet.appellations.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold text-foreground">
            Autres intitulés ({sheet.appellations.length})
          </summary>
          <p className="mt-1 text-muted">{sheet.appellations.join(' · ')}</p>
        </details>
      )}

      <p className="text-xs text-faint">
        Source :{' '}
        <a href={ROME_SOURCE_URL} className="underline hover:text-muted" target="_blank" rel="noopener noreferrer">
          France Travail, ROME 4.0
        </a>
        {sheet.updatedAt !== null ? ` — fiche lue le ${formatDate(sheet.updatedAt)}.` : '.'}
      </p>
    </div>
  );
}

function Paragraphs({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 text-foreground leading-relaxed">
      {text.split('\n').map((line, index) => (
        <p key={index}>{line}</p>
      ))}
    </div>
  );
}

function Chips({ items }: { items: string[] }) {
  return (
    <ul className="mt-1 flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li key={item} className="rounded-lg border border-border px-2 py-0.5 text-xs text-muted">
          {item}
        </li>
      ))}
    </ul>
  );
}
