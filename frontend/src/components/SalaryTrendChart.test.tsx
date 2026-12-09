import { render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SalaryTrendPoint } from '@/lib/api';

/** En jsdom, `ResponsiveContainer` mesure 0×0 et ne rend rien : on lui impose une taille. */
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) =>
      React.createElement(actual.ResponsiveContainer, { width: 640, height: 320, children }),
  };
});

const { SalaryTrendChart } = await import('./SalaryTrendChart');

function point(month: string, median: number | null, beforeCollection = false): SalaryTrendPoint {
  return { month, offers: 40, salary: { median, sampleSize: median === null ? 3 : 40, minSampleSize: 30 }, beforeCollection };
}

describe('SalaryTrendChart', () => {
  it('trace une courbe et donne les valeurs en tableau', () => {
    const { container } = render(<SalaryTrendChart points={[point('2026-11', 25000), point('2026-12', 26000)]} />);

    expect(container.querySelector('.recharts-line')).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('déc. 2026')).toBeInTheDocument();
  });

  it('ne trace rien sans aucune médiane publiable, et le dit', () => {
    const { container } = render(<SalaryTrendChart points={[point('2026-12', null)]} />);

    expect(container.querySelector('.recharts-line')).not.toBeInTheDocument();
    expect(screen.getByText(/Pas encore assez/)).toBeInTheDocument();
  });

  it('prévient quand des mois précèdent la collecte', () => {
    render(<SalaryTrendChart points={[point('2026-10', 25000, true), point('2026-11', 25500)]} />);

    expect(screen.getByText(/antérieurs au début de la collecte/)).toBeInTheDocument();
  });
});
