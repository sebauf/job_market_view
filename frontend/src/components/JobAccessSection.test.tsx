import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { JobAccess } from '@/lib/api';
import { JobAccessSection, rateText } from './JobAccessSection';

function aView(overrides: Partial<JobAccess> = {}): JobAccess {
  return {
    romeCode: 'M1805',
    period: '2025T4',
    periodLabel: '4e trimestre 2025',
    minCohort: 30,
    mainDuration: 'SUP1M',
    durations: [
      { code: 'SUP1M', label: 'Emploi > 1 mois', count: 150, rate: 42.9 },
      { code: 'DURABLE', label: 'Emploi durable (> 6 mois)', count: 60, rate: 20 },
    ],
    departements: [
      { departementCode: '69', departementName: 'Rhône', count: 30, rate: 60 },
      { departementCode: '75', departementName: 'Paris', count: 120, rate: null },
    ],
    ...overrides,
  };
}

describe('JobAccessSection', () => {
  it('annonce l’absence de données', () => {
    render(<JobAccessSection view={aView({ period: null, periodLabel: null, durations: [], departements: [] })} />);

    expect(screen.getByText(/pas encore collectées/)).toBeInTheDocument();
  });

  it('montre les taux par durée d’emploi, les départements et la source', () => {
    render(<JobAccessSection view={aView()} />);

    expect(screen.getByText('43 %')).toBeInTheDocument();
    expect(screen.getByText('Emploi > 1 mois, dans les 6 mois')).toBeInTheDocument();
    expect(screen.getByText('20 %')).toBeInTheDocument();
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Rhône');
    expect(screen.getAllByRole('row')[2]).toHaveTextContent('—');
    expect(screen.getByRole('link', { name: /API Accès à l’emploi/ })).toBeInTheDocument();
    expect(screen.getByText(/4e trimestre 2025/)).toBeInTheDocument();
  });

  it('ne montre que le département demandé', () => {
    render(<JobAccessSection view={aView()} departement="69" />);

    expect(screen.getByText('60 %')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('formate un taux', () => {
    expect(rateText(null)).toBe('—');
    expect(rateText(49.6)).toBe('50 %');
  });
});
