import { contractCategoryLabel } from 'src/shared/domain/contract-category';
import { OfferDetailView, OfferSummaryView } from '../application/ports/offer.read-model';
import { franceTravailOfferUrl } from '../domain/offer-links';
import { OfferDocument } from './offer.document';

/** Offre pas encore normalisée par le pipeline : sa catégorie n'est pas connue. */
const UNNORMALIZED_CATEGORY = 'unknown';

/**
 * Document Mongo → vue de l'API. Fonction pure, défensive : l'API France
 * Travail omet les champs vides, et une offre peut ne pas être encore
 * normalisée. Tout champ absent devient `null`, jamais `undefined`.
 */
export function toOfferSummary(doc: OfferDocument): OfferSummaryView {
  const { payload, normalized } = doc;
  const category = normalized?.contract?.category ?? UNNORMALIZED_CATEGORY;
  return {
    id: doc._id,
    title: text(payload.intitule) ?? 'Offre sans intitulé',
    company: text(payload.entreprise?.nom),
    place: text(payload.lieuTravail?.libelle),
    regionName: text(normalized?.location?.regionName),
    romeCode: text(payload.romeCode),
    romeLabel: text(payload.romeLibelle),
    contract: {
      category,
      label: contractCategoryLabel(category),
      detail: text(payload.typeContratLibelle),
    },
    salary: {
      label: text(payload.salaire?.libelle) ?? text(payload.salaire?.commentaire),
      fullTimeAnnualMin: amount(normalized?.salary?.fullTimeAnnualMin),
      fullTimeAnnualMax: amount(normalized?.salary?.fullTimeAnnualMax),
    },
    publishedAt: text(payload.dateCreation),
  };
}

export function toOfferDetail(doc: OfferDocument): OfferDetailView {
  const { payload, normalized } = doc;
  return {
    ...toOfferSummary(doc),
    description: text(payload.description),
    experience: text(payload.experienceLibelle),
    qualification: text(payload.qualificationLibelle),
    sector: text(payload.secteurActiviteLibelle),
    workingTime: text(payload.dureeTravailLibelle),
    workStudy: normalized?.contract?.workStudy ?? payload.alternance === true,
    status: doc.status === 'closed' ? 'closed' : 'open',
    updatedAt: text(payload.dateActualisation),
    firstSeenAt: doc.firstSeenAt.toISOString(),
    lastSeenAt: doc.lastSeenAt.toISOString(),
    closedAt: doc.closedAt ? doc.closedAt.toISOString() : null,
    salaryFlags: Array.isArray(normalized?.salary?.flags) ? [...normalized.salary.flags] : [],
    franceTravailUrl: franceTravailOfferUrl(doc._id),
    partnerUrl: httpsUrl(payload.origineOffre?.urlOrigine),
  };
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function amount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Lien vers le site d'un partenaire : seulement en HTTPS. L'URL vient d'un
 * tiers et finit dans un `href` : un `javascript:` y serait exécuté au clic.
 */
function httpsUrl(value: unknown): string | null {
  const raw = text(value);
  if (raw === null) return null;
  try {
    return new URL(raw).protocol === 'https:' ? raw : null;
  } catch {
    return null;
  }
}
