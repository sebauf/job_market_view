import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { aHistoryPoint, someDailyFigures } from '@/testing/fixtures';
import { DailyTrendChart } from './DailyTrendChart';

describe('DailyTrendChart', () => {
  it('explique qu’il faut deux jours de collecte avant de tracer', () => {
    render(<DailyTrendChart points={[aHistoryPoint('2026-12-10')]} />);

    expect(screen.getByText(/après deux jours de collecte/)).toBeInTheDocument();
  });

  it('change d’indicateur et marque les jours de collecte incomplète', () => {
    render(
      <DailyTrendChart
        points={[
          aHistoryPoint('2026-12-09', { scanComplete: false }),
          aHistoryPoint('2026-12-10', { figures: someDailyFigures({ openOffers: 1300 }) }),
        ]}
      />,
    );

    expect(screen.getByRole('radio', { name: 'Offres ouvertes' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'Salaire médian' }));

    expect(screen.getByRole('radio', { name: 'Salaire médian' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('columnheader', { name: 'Salaire médian' })).toBeInTheDocument();
    expect(screen.getByText('9 déc. *')).toBeInTheDocument();
    expect(screen.getByText('* collecte incomplète ce jour-là.')).toBeInTheDocument();
  });
});
