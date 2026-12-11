/**
 * Fiche d'un métier ROME 4.0 (collection `rome_job_sheets`, recopiée par
 * pipeline/src/collect/rome_job_sheets.py depuis l'API ROME 4.0 Métiers).
 *
 * Le pipeline écrit d'abord un résumé (liste de l'API), puis le détail par
 * lots de 300 fiches par nuit : tant que `detailsSeenAt` manque, compétences,
 * contextes, centres d'intérêt et thèmes sont absents (`detailed: false`).
 */
export interface JobSheet {
  code: string;
  label: string;
  definition: string | null;
  access: string | null;
  appellations: string[];
  executive: boolean;
  regulated: boolean;
  transitions: { ecological: boolean; digital: boolean; demographic: boolean };
  keySkills: { kind: string | null; label: string }[];
  workContexts: { category: string | null; label: string }[];
  interests: string[];
  themes: string[];
  seenAt: Date | null;
  detailsSeenAt: Date | null;
}

export interface WorkContextGroup {
  category: string;
  label: string;
  items: string[];
}

/** Libellés des catégories de contexte de travail du ROME 4.0 ; une catégorie inconnue garde un libellé dérivé de son code. */
export const WORK_CONTEXT_LABELS: Readonly<Record<string, string>> = {
  CONDITIONS_TRAVAIL: 'Conditions de travail',
  HORAIRE_ET_DUREE_TRAVAIL: 'Horaires et durée du travail',
  LIEU_ET_DEPLACEMENT: 'Lieux et déplacements',
  STATUT_EMPLOI: "Statut d'emploi",
  TYPE_BENEFICIAIRE: 'Publics',
  TYPE_STRUCTURE_ACCUEIL: 'Structures',
};

const OTHER_CONTEXTS = 'AUTRES';

/** Groupe les contextes de travail par catégorie, dans l'ordre de première apparition. */
export function groupWorkContexts(contexts: JobSheet['workContexts']): WorkContextGroup[] {
  const groups = new Map<string, WorkContextGroup>();
  for (const context of contexts) {
    const category = context.category ?? OTHER_CONTEXTS;
    const group = groups.get(category) ?? { category, label: workContextLabel(category), items: [] };
    if (!group.items.includes(context.label)) group.items.push(context.label);
    groups.set(category, group);
  }
  return [...groups.values()];
}

function workContextLabel(category: string): string {
  if (category === OTHER_CONTEXTS) return 'Autres contextes';
  const known = WORK_CONTEXT_LABELS[category];
  if (known) return known;
  const words = category.toLowerCase().replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Transitions auxquelles le métier participe, en libellés lisibles. */
export function transitionLabels(transitions: JobSheet['transitions']): string[] {
  return [
    transitions.ecological ? 'Transition écologique' : null,
    transitions.digital ? 'Transition numérique' : null,
    transitions.demographic ? 'Transition démographique' : null,
  ].filter((label): label is string => label !== null);
}
