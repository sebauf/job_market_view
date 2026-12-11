import { OfferDocument } from './offer.document';
import { toOfferDetail, toOfferSummary } from './offer.mapper';

function aDocument(overrides: Partial<OfferDocument> = {}): OfferDocument {
  return {
    _id: 'TEST002',
    status: 'open',
    firstSeenAt: new Date('2026-12-01T02:00:00Z'),
    lastSeenAt: new Date('2026-12-09T02:00:00Z'),
    closedAt: null,
    payload: {
      intitule: 'Opérateur station de triage (H/F)',
      dateCreation: '2026-10-29T09:49:19.036Z',
      romeCode: 'K2304',
      typeContratLibelle: 'CDI',
      salaire: { libelle: 'Annuel de 25000.0 Euros - Sur 13 mois' },
      entreprise: { nom: 'Tri Nord' },
      lieuTravail: { libelle: '51 - MATOUGUES' },
    },
    normalized: {
      location: { regionCode: '44', regionName: 'Grand Est' },
      contract: { category: 'cdi', workStudy: false },
      salary: { status: 'parsed', fullTimeAnnualMin: 25000, fullTimeAnnualMax: 25000, flags: [] },
    },
    ...overrides,
  };
}

describe('toOfferSummary', () => {
  it('reprend les champs de l’offre normalisée', () => {
    expect(toOfferSummary(aDocument())).toEqual({
      id: 'TEST002',
      title: 'Opérateur station de triage (H/F)',
      company: 'Tri Nord',
      companyVia: null,
      place: '51 - MATOUGUES',
      regionName: 'Grand Est',
      romeCode: 'K2304',
      romeLabel: null,
      contract: { category: 'cdi', label: 'CDI', detail: 'CDI' },
      salary: { label: 'Annuel de 25000.0 Euros - Sur 13 mois', fullTimeAnnualMin: 25000, fullTimeAnnualMax: 25000 },
      publishedAt: '2026-10-29T09:49:19.036Z',
    });
  });

  it('donne des null, jamais des undefined, pour une offre pas encore normalisée et presque vide', () => {
    const summary = toOfferSummary(aDocument({ payload: {}, normalized: undefined }));

    expect(summary).toMatchObject({
      title: 'Offre sans intitulé',
      company: null,
      companyVia: null,
      regionName: null,
      contract: { category: 'unknown', label: 'Non précisé', detail: null },
      salary: { label: null, fullTimeAnnualMin: null, fullTimeAnnualMax: null },
    });
    expect(JSON.stringify(summary)).not.toContain('undefined');
  });

  it('se rabat sur le commentaire de salaire sans libellé', () => {
    expect(toOfferSummary(aDocument({ payload: { salaire: { commentaire: 'Selon profil' } } })).salary.label).toBe(
      'Selon profil',
    );
  });
});

describe('entreprise non communiquée', () => {
  const unnamed = { origineOffre: { origine: '2', partenaires: [{ nom: 'DIRECTEMPLOI' }, { nom: 'INDEED' }] } };

  it('nomme le partenaire normalisé quand l’entreprise manque', () => {
    const doc = aDocument({
      payload: unnamed,
      normalized: { company: { name: null, status: 'partner_unnamed', via: 'DIRECTEMPLOI', intermediary: false } },
    });

    expect(toOfferSummary(doc)).toMatchObject({ company: null, companyVia: 'DIRECTEMPLOI' });
  });

  it('lit le premier partenaire du payload pour une offre pas encore normalisée en version 3', () => {
    expect(toOfferSummary(aDocument({ payload: unnamed })).companyVia).toBe('DIRECTEMPLOI');
  });

  it('ne cite pas de partenaire quand l’entreprise est nommée', () => {
    const doc = aDocument({ payload: { ...unnamed, entreprise: { nom: 'Tri Nord' } } });

    expect(toOfferSummary(doc)).toMatchObject({ company: 'Tri Nord', companyVia: null });
  });
});

describe('toOfferDetail', () => {
  it('construit le lien France Travail et date la fermeture', () => {
    const detail = toOfferDetail(aDocument({ status: 'closed', closedAt: new Date('2026-12-08T02:00:00Z') }));

    expect(detail.franceTravailUrl).toBe('https://candidat.francetravail.fr/offres/recherche/detail/TEST002');
    expect(detail).toMatchObject({ status: 'closed', closedAt: '2026-12-08T02:00:00.000Z' });
  });

  it.each([
    ['javascript:alert(1)', null],
    ['http://partenaire.example/offre', null],
    ['pas une url', null],
    ['https://partenaire.example/offre/1', 'https://partenaire.example/offre/1'],
  ])('ne garde le lien partenaire %p qu’en HTTPS', (url, expected) => {
    expect(toOfferDetail(aDocument({ payload: { origineOffre: { urlOrigine: url } } })).partnerUrl).toBe(expected);
  });
});
