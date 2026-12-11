import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { JobBridges } from '@/lib/api';
import { JobBridgesSection, salaryGapText } from './JobBridgesSection';

function bridges(overrides: Partial<JobBridges> = {}): JobBridges {
  return {
    romeCode: 'M1805',
    departementCode: null,
    date: '2026-12-11',
    detailed: true,
    source: { openOffers: 300, salaryMedian: 40_000, jobseekersPerOffer: 0.5 },
    minSharedSkills: 3,
    minSimilarity: 0.15,
    bridges: [
      {
        romeCode: 'M1806',
        label: 'Conseil en systèmes d’information',
        regulated: true,
        similarity: 0.6,
        sharedSkills: ['Concevoir', 'Tester', 'Documenter'],
        openOffers: 120,
        salaryMedian: 45_500,
        salaryGap: 5_500,
        jobseekersPerOffer: 5,
      },
    ],
    ...overrides,
  };
}

describe('salaryGapText', () => {
  it('signe l’écart, rien s’il est nul ou inconnu', () => {
    expect(salaryGapText(5_500)).toMatch(/^\+5\s500\s€$/);
    expect(salaryGapText(-1_200)).toMatch(/^−1\s200\s€$/);
    expect(salaryGapText(0)).toBeNull();
    expect(salaryGapText(null)).toBeNull();
  });
});

describe('JobBridgesSection', () => {
  it('liste les passerelles avec leurs chiffres et leurs compétences communes', () => {
    render(<JobBridgesSection bridges={bridges()} href={(code) => `/jobs/${code}`} />);

    expect(screen.getByRole('link', { name: 'Conseil en systèmes d’information' })).toHaveAttribute('href', '/jobs/M1806');
    expect(screen.getByText(/3 compétences communes · 60 %/)).toBeInTheDocument();
    expect(screen.getByText('accès réglementé')).toBeInTheDocument();
    expect(screen.getByText('Documenter')).toBeInTheDocument();
  });

  it('dit pourquoi aucune passerelle n’est affichée', () => {
    const { rerender } = render(<JobBridgesSection bridges={bridges({ detailed: false, bridges: [] })} href={() => ''} />);
    expect(screen.getByText(/pas encore détaillée/)).toBeInTheDocument();
    rerender(<JobBridgesSection bridges={bridges({ bridges: [] })} href={() => ''} />);
    expect(screen.getByText(/au moins 3 compétences/)).toBeInTheDocument();
  });
});
