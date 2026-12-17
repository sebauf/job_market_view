import {
  OfferDetailView,
  OfferFacetsView,
  OfferPageView,
  OfferReadModel,
  OfferSummaryView,
} from '../application/ports/offer.read-model';
import { OfferId } from '../domain/offer-id';
import { OfferSearch } from '../domain/offer-search';

export function anOfferSummary(overrides: Partial<OfferSummaryView> = {}): OfferSummaryView {
  return {
    id: '201ABCD',
    source: { code: 'france_travail', name: 'France Travail', siteUrl: 'https://francetravail.io/data/api/offres-emploi' },
    title: 'Agent de tri de colis (H/F)',
    company: 'Colis Express',
    companyVia: null,
    place: '76 - Sandouville',
    regionName: 'Normandie',
    romeCode: 'K2304',
    romeLabel: 'Agent de tri',
    contract: { category: 'interim', label: 'Intérim', detail: 'Intérim - 3 Mois' },
    salary: { label: 'Horaire de 12.5 Euros', fullTimeAnnualMin: 22750, fullTimeAnnualMax: 22750 },
    publishedAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  };
}

export function anOfferDetail(overrides: Partial<OfferDetailView> = {}): OfferDetailView {
  return {
    ...anOfferSummary(),
    description: 'Tri de colis en entrepôt.',
    experience: 'Débutant accepté',
    qualification: 'Ouvrier qualifié',
    sector: 'Activités de poste et de courrier',
    workingTime: '35H/semaine',
    workStudy: false,
    status: 'open',
    updatedAt: '2026-12-02T08:00:00.000Z',
    firstSeenAt: '2026-12-01T02:00:00.000Z',
    lastSeenAt: '2026-12-09T02:00:00.000Z',
    closedAt: null,
    salaryFlags: [],
    offerUrl: 'https://candidat.francetravail.fr/offres/recherche/detail/201ABCD',
    partnerUrl: null,
    ...overrides,
  };
}

/** Double du port : renvoie ce qu'on lui donne et garde la dernière recherche reçue. */
export class FakeOfferReadModel extends OfferReadModel {
  lastSearch: OfferSearch | null = null;

  constructor(
    private readonly page: OfferPageView = { items: [anOfferSummary()], total: 1 },
    private readonly details: OfferDetailView[] = [anOfferDetail()],
  ) {
    super();
  }

  async search(search: OfferSearch): Promise<OfferPageView> {
    this.lastSearch = search;
    return this.page;
  }

  async facets(search: OfferSearch, salarySteps: readonly number[]): Promise<OfferFacetsView> {
    this.lastSearch = search;
    const empty = { all: 0, values: [] };
    const steps = { all: 0, steps: salarySteps.map((step) => ({ step, count: 0 })) };
    return { total: this.page.total, rome: empty, region: empty, contract: empty, source: empty, salaryMin: steps, salaryMax: steps };
  }

  async findById(id: OfferId): Promise<OfferDetailView | null> {
    return this.details.find((offer) => offer.id === id.value) ?? null;
  }
}
