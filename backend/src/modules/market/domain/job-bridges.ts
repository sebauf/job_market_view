import { foldLabel } from './job-profile';

/**
 * Passerelles de reconversion : métiers proches d'un métier, mesurés par les
 * compétences principales que leurs fiches ROME 4.0 ont en commun.
 *
 * L'API ROME 4.0 refuse de rendre ses « mobilités » (métiers proches) à notre
 * application (cf. pipeline/README.md, fiches métiers) : la proximité est donc
 * calculée ici, à partir des compétences principales recopiées par le
 * pipeline dans `rome_job_sheets`. Elle est explicable : on montre les
 * compétences partagées.
 */

/** Compétences principales d'une fiche ROME détaillée. */
export interface JobSkills {
  romeCode: string;
  label: string;
  /** Accès réglementé (diplôme ou autorisation exigés) : une passerelle ne suffit pas. */
  regulated: boolean;
  skills: string[];
}

export interface Bridge {
  romeCode: string;
  label: string;
  regulated: boolean;
  /** Indice de Jaccard : compétences partagées ÷ compétences de l'un ou de l'autre, de 0 à 1. */
  similarity: number;
  sharedSkills: string[];
}

/**
 * Compétences partagées minimales pour parler de passerelle : 3. Une ou deux
 * compétences communes relient souvent des métiers sans rapport (« Accueillir
 * une clientèle », « Respecter les règles d'hygiène »).
 */
export const MIN_SHARED_SKILLS = 3;

/**
 * Proximité minimale : 0,15, soit au moins une compétence sur sept en commun
 * entre les deux fiches réunies. Choix d'affichage, à revoir sur la
 * distribution réelle des indices (aucune donnée publique ne fixe ce seuil).
 */
export const MIN_SIMILARITY = 0.15;

/** Passerelles affichées au plus. */
export const MAX_BRIDGES = 8;

/** Indice de Jaccard de deux ensembles ; 0 si les deux sont vides. */
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  for (const item of a) if (b.has(item)) shared += 1;
  return shared / (a.size + b.size - shared);
}

/**
 * Fonction pure : les métiers les plus proches de `source` parmi `candidates`,
 * du plus proche au moins proche (à égalité, par code), au-delà des seuils.
 */
export function findBridges(source: JobSkills, candidates: JobSkills[], limit = MAX_BRIDGES): Bridge[] {
  const sourceSkills = foldedSkills(source.skills);
  return candidates
    .filter((candidate) => candidate.romeCode !== source.romeCode)
    .map((candidate) => {
      const candidateSkills = foldedSkills(candidate.skills);
      const shared = candidate.skills.filter((skill, index, all) => {
        const folded = foldLabel(skill);
        return sourceSkills.has(folded) && all.findIndex((other) => foldLabel(other) === folded) === index;
      });
      return {
        romeCode: candidate.romeCode,
        label: candidate.label,
        regulated: candidate.regulated,
        similarity: jaccard(sourceSkills, candidateSkills),
        sharedSkills: shared,
      };
    })
    .filter((bridge) => bridge.sharedSkills.length >= MIN_SHARED_SKILLS && bridge.similarity >= MIN_SIMILARITY)
    .sort((a, b) => b.similarity - a.similarity || a.romeCode.localeCompare(b.romeCode))
    .slice(0, limit);
}

function foldedSkills(skills: string[]): Set<string> {
  return new Set(skills.map(foldLabel).filter((skill) => skill.length > 0));
}
