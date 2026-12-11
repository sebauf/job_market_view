import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { HiringCompanies, HiringCompaniesDepartement } from '@/lib/api';
import { HiringCompaniesSection, VISIBLE_DEPARTEMENTS } from './HiringCompaniesSection';

function aRow(departementCode: string, overrides: Partial<HiringCompaniesDepartement> = {}): HiringCompaniesDepartement {
  return {
    departementCode,
    departementName: `Département ${departementCode}`,
    romeCode: 'M1805',
    companies: 420,
    publishers: 85,
    openOffers: 1200,
    fetchedOn: '2026-12-10',
    ...overrides,
  };
}

function aView(rows: HiringCompaniesDepartement[]): HiringCompanies {
  return {
    romeCode: 'M1805',
    minOpenOffers: 30,
    fetchedOn: '2026-12-10',
    totalCompanies: rows.reduce((total, row) => total + row.companies, 0),
    departements: rows,
  };
}

describe('HiringCompaniesSection', () => {
  it('explique pourquoi rien n’est encore relevé', () => {
    render(<HiringCompaniesSection view={aView([])} />);

    expect(screen.getByText(/au moins 30 offres ouvertes/)).toBeInTheDocument();
  });

  it('donne le total et replie les départements au-delà des premiers', () => {
    const rows = Array.from({ length: VISIBLE_DEPARTEMENTS + 2 }, (_, index) => aRow(String(10 + index), { companies: 100 }));
    render(<HiringCompaniesSection view={aView(rows)} />);

    expect(screen.getByText('1 200')).toBeInTheDocument();
    expect(screen.getByText('2 autres départements')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'France Travail, API La Bonne Boite' })).toBeInTheDocument();
    expect(screen.getByText(/relevé du 10 déc\./)).toBeInTheDocument();
  });

  it('ne montre que le département demandé', () => {
    render(<HiringCompaniesSection view={aView([aRow('75'), aRow('69', { companies: 130, publishers: 40 })])} departement="69" />);

    expect(screen.getByText('130')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('signale un département pas encore relevé', () => {
    render(<HiringCompaniesSection view={aView([aRow('75')])} departement="69" />);

    expect(screen.getByText(/Pas encore relevé ici/)).toBeInTheDocument();
  });
});
