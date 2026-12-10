import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { someDailyFigures } from '@/testing/fixtures';
import { DailyFiguresGrid } from './DailyFigures';

/** Espaces insécables de Intl remplacés, pour comparer du texte lisible. */
const text = (node: HTMLElement) => node.textContent?.replace(/ | /g, ' ');

describe('DailyFiguresGrid', () => {
  it('affiche stock, flux, ancienneté et salaire avec sa moitié centrale', () => {
    const { container } = render(<DailyFiguresGrid figures={someDailyFigures()} scanComplete />);
    const content = text(container);

    expect(content).toContain('1 200offres ouvertes');
    expect(content).toContain('+85nouvelles depuis la veille');
    expect(content).toContain('13 jâge médian');
    expect(content).toContain('26 % en ligne depuis plus de 30 j');
    expect(content).toContain('21 j');
    expect(content).toContain('moitié centrale : 24 000 € – 33 000 €');
    expect(screen.queryByText(/Collecte incomplète/)).not.toBeInTheDocument();
  });

  it('montre l’effectif quand le salaire est masqué, et signale une collecte incomplète', () => {
    const figures = someDailyFigures({
      salary: { sampleSize: 4, median: null, q1: null, q3: null, minSampleSize: 30 },
    });

    render(<DailyFiguresGrid figures={figures} scanComplete={false} />);

    expect(screen.getByText('Effectif insuffisant')).toBeInTheDocument();
    expect(screen.getByText('4 offres à salaire lisible, 30 requises')).toBeInTheDocument();
    expect(screen.getByText(/Collecte incomplète/)).toBeInTheDocument();
  });
});
