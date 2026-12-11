import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { MarketHistory, MarketHistoryPoint } from '@/lib/api';
import { changeText, MarketHistoryChart, quarterLabel } from './MarketHistoryChart';

function aPoint(period: string, overrides: Partial<MarketHistoryPoint> = {}): MarketHistoryPoint {
  return {
    period,
    offersAll: 1200,
    offersFt: 400,
    offersAll12m: 4800,
    jobseekersAbc: 2400,
    jobseekersA: 1800,
    jobseekersPerOffer: 2,
    departements: 96,
    ...overrides,
  };
}

function aHistory(overrides: Partial<MarketHistory> = {}): MarketHistory {
  return {
    romeCode: 'M1805',
    departementCode: null,
    departementName: null,
    latestPeriod: '2026T2',
    latestPeriodLabel: '2e trimestre 2026',
    pendingPeriod: null,
    minOffersForRatio: 30,
    points: [aPoint('2025T2'), aPoint('2026T1'), aPoint('2026T2', { offersAll: 20, jobseekersPerOffer: null })],
    yearOverYear: { previousPeriod: '2025T2', offersAll12m: -0.123, jobseekersAbc: 0.05 },
    ...overrides,
  };
}

describe('MarketHistoryChart', () => {
  it('annonce l’absence de données', () => {
    render(<MarketHistoryChart history={aHistory({ points: [], yearOverYear: null })} scopeLabel="France" />);

    expect(screen.getByText(/pas encore collectées/)).toBeInTheDocument();
  });

  it('montre l’évolution sur un an, le tableau des trimestres et la source', () => {
    render(<MarketHistoryChart history={aHistory()} scopeLabel="Départements collectés" />);

    expect(screen.getByText('−12 %')).toBeInTheDocument();
    expect(screen.getByText('offres sur 12 mois, par rapport au T2 2025')).toBeInTheDocument();
    expect(screen.getByText('+5 %')).toBeInTheDocument();
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('T2 2026');
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('—');
    expect(screen.getByRole('link', { name: 'France Travail, API Marché du travail' })).toBeInTheDocument();
    expect(screen.getByText(/jusqu’au 2e trimestre 2026/)).toBeInTheDocument();
  });

  it('change d’indicateur et signale un trimestre en cours de collecte', () => {
    render(<MarketHistoryChart history={aHistory({ pendingPeriod: '2026T3' })} scopeLabel="France" />);

    fireEvent.click(screen.getByRole('radio', { name: 'Demandeurs par offre' }));

    expect(screen.getByRole('radio', { name: 'Demandeurs par offre' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/T3 2026 est publié mais encore en cours de collecte/)).toBeInTheDocument();
  });
});

describe('quarterLabel et changeText', () => {
  it('formate un trimestre et une variation', () => {
    expect(quarterLabel('2021T1')).toBe('T1 2021');
    expect(changeText(0.004)).toBe('0 %');
    expect(changeText(0.25)).toBe('+25 %');
    expect(changeText(null)).toBe('—');
  });
});
