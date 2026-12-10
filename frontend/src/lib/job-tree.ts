import type { JobTree } from './api';

/**
 * Libellé de chaque nœud de l'arbre des métiers, par code (`K`, `K23`,
 * `K2304`) : pour nommer les puces des filtres actifs sans reparcourir l'arbre.
 */
export function romeLabels(tree: JobTree): Map<string, string> {
  const labels = new Map<string, string>();
  for (const grand of tree.grandDomains) {
    labels.set(grand.code, grand.label);
    for (const domain of grand.domains) {
      labels.set(domain.code, domain.label);
      for (const job of domain.jobs) labels.set(job.code, job.label);
    }
  }
  return labels;
}

/**
 * Vrai si un code coché est ce nœud **ou un de ses descendants** : son niveau
 * s'ouvre alors d'emblée, pour que la sélection en cours soit visible.
 */
export function containsSelection(nodeCode: string, selected: readonly string[]): boolean {
  return selected.some((code) => code.startsWith(nodeCode));
}

/**
 * Vrai si un **ancêtre** du nœud (son grand domaine ou son domaine) est coché :
 * le nœud est alors déjà inclus, quel que soit l'état de sa propre case.
 */
export function includedByAncestor(nodeCode: string, selected: readonly string[]): boolean {
  return selected.some((code) => code.length < nodeCode.length && nodeCode.startsWith(code));
}
