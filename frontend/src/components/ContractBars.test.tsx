import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ContractBars } from './ContractBars';

describe('ContractBars', () => {
  it('affiche chaque contrat avec sa part et son effectif', () => {
    render(
      <ContractBars
        contracts={[
          { category: 'cdi', label: 'CDI', count: 150, share: 0.75 },
          { category: 'cdd', label: 'CDD', count: 50, share: 0.25 },
        ]}
      />,
    );

    expect(screen.getByText('CDI')).toBeInTheDocument();
    expect(screen.getByText(/75\s%/)).toBeInTheDocument();
    expect(screen.getByTitle('CDD : 50 offres')).toBeInTheDocument();
  });

  it('le dit quand il n’y a aucune offre', () => {
    render(<ContractBars contracts={[]} />);

    expect(screen.getByText('Aucune offre ouverte.')).toBeInTheDocument();
  });
});
