import { RomeLevel } from 'src/shared/domain/rome-node-code';

/** Un nœud du référentiel ROME (collection `rome_referential`, écrite par le pipeline). */
export interface RomeReferentialNode {
  code: string;
  level: RomeLevel;
  label: string;
}

/** Offres ouvertes d'un métier, et le libellé que portent ses offres. */
export interface RomeOfferCount {
  romeCode: string;
  romeLabel: string | null;
  openOffers: number;
}

export interface JobTreeJob {
  code: string;
  label: string;
  openOffers: number;
}

export interface JobTreeDomain extends JobTreeJob {
  jobs: JobTreeJob[];
}

export interface JobTreeGrandDomain extends JobTreeJob {
  domains: JobTreeDomain[];
}

const METIER_CODE = /^[A-N]\d{4}$/;

/**
 * Arbre grands domaines > domaines > métiers des offres ouvertes, avec leur
 * effectif à chaque niveau — règle pure, sans base.
 *
 * - **Seuls les nœuds qui ont au moins une offre** apparaissent : cocher un
 *   métier sans offre ne mènerait qu'à une liste vide.
 * - La hiérarchie vient du **code** (préfixes de 1 et 3 caractères), pas du
 *   référentiel : une offre au code absent du référentiel (référentiel pas
 *   encore collecté, code récent ou retiré) est quand même classée.
 * - Libellés : le référentiel d'abord ; à défaut, celui des offres pour un
 *   métier ; à défaut, le code.
 * - Tri alphabétique des libellés à chaque niveau (français, sans casse) :
 *   on cherche un métier par son nom, l'effectif est affiché à côté.
 */
export function buildJobTree(referential: RomeReferentialNode[], counts: RomeOfferCount[]): JobTreeGrandDomain[] {
  const labels = new Map(referential.map((node) => [node.code, node.label]));
  const grands = new Map<string, JobTreeGrandDomain & { domainsByCode: Map<string, JobTreeDomain> }>();

  for (const count of counts) {
    if (!METIER_CODE.test(count.romeCode) || count.openOffers <= 0) continue;
    const grandCode = count.romeCode.slice(0, 1);
    const domainCode = count.romeCode.slice(0, 3);

    let grand = grands.get(grandCode);
    if (grand === undefined) {
      grand = { code: grandCode, label: labels.get(grandCode) ?? grandCode, openOffers: 0, domains: [], domainsByCode: new Map() };
      grands.set(grandCode, grand);
    }
    let domain = grand.domainsByCode.get(domainCode);
    if (domain === undefined) {
      domain = { code: domainCode, label: labels.get(domainCode) ?? domainCode, openOffers: 0, jobs: [] };
      grand.domainsByCode.set(domainCode, domain);
      grand.domains.push(domain);
    }
    domain.jobs.push({
      code: count.romeCode,
      label: labels.get(count.romeCode) ?? count.romeLabel ?? count.romeCode,
      openOffers: count.openOffers,
    });
    domain.openOffers += count.openOffers;
    grand.openOffers += count.openOffers;
  }

  return sortByLabel(
    [...grands.values()].map(({ domainsByCode: _unused, ...grand }) => ({
      ...grand,
      domains: sortByLabel(grand.domains.map((domain) => ({ ...domain, jobs: sortByLabel(domain.jobs) }))),
    })),
  );
}

function sortByLabel<T extends { label: string }>(nodes: T[]): T[] {
  return [...nodes].sort((a, b) => a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' }));
}
