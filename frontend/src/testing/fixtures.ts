import type { DailyFigures, DailyHistoryPoint, OfferDetail, OfferSummary } from '@/lib/api';

/** Offre de référence des tests de rendu. */
export function anOffer(overrides: Partial<OfferSummary> = {}): OfferSummary {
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

export function anOfferDetail(overrides: Partial<OfferDetail> = {}): OfferDetail {
  return {
    ...anOffer(),
    description: 'Tri de colis en entrepôt.\nTravail en équipe.',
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

/** Chiffres du jour de référence des tests de rendu. */
export function someDailyFigures(overrides: Partial<DailyFigures> = {}): DailyFigures {
  return {
    openOffers: 1200,
    newOffers: 85,
    closedOffers: 60,
    age: { sampleSize: 1200, median: 12.5, q1: 4, q3: 31, over30DaysShare: 0.26 },
    lifetime: { sampleSize: 60, median: 21, q1: 9, q3: 40 },
    salary: { sampleSize: 400, median: 28000, q1: 24000, q3: 33000, minSampleSize: 30 },
    ...overrides,
  };
}

export function aHistoryPoint(date: string, overrides: Partial<DailyHistoryPoint> = {}): DailyHistoryPoint {
  return { date, scanComplete: true, figures: someDailyFigures(), ...overrides };
}
