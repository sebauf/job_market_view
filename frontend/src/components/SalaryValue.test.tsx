import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SalaryValue } from './SalaryValue';

describe('SalaryValue', () => {
  it('affiche la médiane avec son effectif', () => {
    render(<SalaryValue salary={{ median: 26500, sampleSize: 120, minSampleSize: 30 }} />);

    expect(screen.getByText(/26\s500\s€/)).toBeInTheDocument();
    expect(screen.getByText('médiane sur 120 offres')).toBeInTheDocument();
  });

  it('affiche « effectif insuffisant » plutôt qu’une médiane', () => {
    render(<SalaryValue salary={{ median: null, sampleSize: 4, minSampleSize: 30 }} />);

    expect(screen.getByText('Effectif insuffisant')).toBeInTheDocument();
    expect(screen.getByText('4 offres à salaire lisible, 30 requises')).toBeInTheDocument();
  });
});
