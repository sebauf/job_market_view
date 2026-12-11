import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { JobseekersBreakdown } from '@/lib/api';
import { JobseekersSection, ratioText, VISIBLE_DEPARTEMENTS } from './JobseekersSection';

function departement(code: string, offersAll: number, jobseekersAbc: number, ratio: number | null) {
  return {
    departementCode: code,
    departementName: `Département ${code}`,
    offersAll,
    offersFt: 0,
    jobseekersAbc,
    jobseekersA: 0,
    jobseekersPerOffer: ratio,
  };
}

function breakdown(overrides: Partial<JobseekersBreakdown> = {}): JobseekersBreakdown {
  return {
    romeCode: 'M1805',
    period: '2026T2',
    periodLabel: '2e trimestre 2026',
    minOffersForRatio: 30,
    total: { offersAll: 2460, offersFt: 40, jobseekersAbc: 570, jobseekersA: 410, jobseekersPerOffer: 570 / 2460 },
    departements: [departement('75', 2440, 370, 370 / 2440), departement('69', 20, 200, null)],
    ...overrides,
  };
}

describe('JobseekersSection', () => {
  it('affiche le total, les départements et la source datée', () => {
    render(<JobseekersSection breakdown={breakdown()} />);

    expect(screen.getByText('demandeurs par offre')).toBeInTheDocument();
    expect(screen.getByText('Département 75')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'France Travail, API Marché du travail' })).toBeInTheDocument();
    expect(screen.getByText(/2e trimestre 2026/)).toBeInTheDocument();
  });

  it('replie les départements au-delà des premiers', () => {
    const departements = Array.from({ length: VISIBLE_DEPARTEMENTS + 2 }, (_, index) => departement(`${index + 10}`, 100, 100, 1));
    render(<JobseekersSection breakdown={breakdown({ departements })} />);

    expect(screen.getByText('2 autres départements')).toBeInTheDocument();
  });

  it('le dit quand rien n’a encore été collecté', () => {
    render(<JobseekersSection breakdown={breakdown({ period: null, periodLabel: null, total: null, departements: [] })} />);

    expect(screen.getByText(/pas encore collectées/)).toBeInTheDocument();
  });

  it('formate le ratio', () => {
    expect(ratioText(null)).toBe('—');
    expect(ratioText(0.15)).toBe('0,2');
    expect(ratioText(12.4)).toBe('12');
  });
});
