import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { anOffer } from '@/testing/fixtures';
import { OfferCard } from './OfferCard';

describe('OfferCard', () => {
  it('mène au détail de l’offre et résume l’essentiel', () => {
    render(<OfferCard offer={anOffer()} />);

    expect(screen.getByRole('link')).toHaveAttribute('href', '/offers/201ABCD');
    expect(screen.getByText('Agent de tri de colis (H/F)')).toBeInTheDocument();
    expect(screen.getByText('Colis Express · 76 - Sandouville')).toBeInTheDocument();
    expect(screen.getByText('Intérim')).toBeInTheDocument();
    expect(screen.getByText(/22\s750\s€ \/ an/)).toBeInTheDocument();
  });

  it('n’affiche ni salaire ni lieu inventés quand ils manquent', () => {
    render(
      <OfferCard
        offer={anOffer({
          company: null,
          place: null,
          salary: { label: null, fullTimeAnnualMin: null, fullTimeAnnualMax: null },
        })}
      />,
    );

    expect(screen.getByText('Entreprise non communiquée · Lieu non précisé')).toBeInTheDocument();
    expect(screen.queryByText(/\/ an/)).not.toBeInTheDocument();
  });

  it('nomme le partenaire quand l’entreprise n’est pas communiquée', () => {
    render(<OfferCard offer={anOffer({ company: null, companyVia: 'DIRECTEMPLOI' })} />);

    expect(screen.getByText('Entreprise non communiquée (offre DirectEmploi) · 76 - Sandouville')).toBeInTheDocument();
  });
});

describe('OfferCard — autres sources', () => {
  it('cite la source d’une offre Adzuna par un lien vers son site, à côté du lien vers le détail', () => {
    render(
      <OfferCard
        offer={anOffer({ id: 'adzuna-4950123456', source: { code: 'adzuna', name: 'Adzuna', siteUrl: 'https://www.adzuna.fr' } })}
      />,
    );

    expect(screen.getByRole('link', { name: 'Adzuna' })).toHaveAttribute('href', 'https://www.adzuna.fr');
    expect(screen.getByRole('link', { name: /Agent de tri/ })).toHaveAttribute('href', '/offers/adzuna-4950123456');
  });

  it('ne répète pas France Travail sur chaque carte', () => {
    render(<OfferCard offer={anOffer()} />);

    expect(screen.queryByText('France Travail')).not.toBeInTheDocument();
  });
});
