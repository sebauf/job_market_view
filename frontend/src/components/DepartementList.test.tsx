import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { someDailyFigures } from '@/testing/fixtures';
import { DepartementList } from './DepartementList';

describe('DepartementList', () => {
  it('relie chaque département à sa fiche, sauf la case sans département précis', () => {
    render(
      <DepartementList
        href={(code) => `/departements/${code}?rome=K2304`}
        departements={[
          { departementCode: '69', departementName: 'Rhône', figures: someDailyFigures() },
          { departementCode: 'unknown', departementName: 'Sans département précis', figures: someDailyFigures() },
        ]}
      />,
    );

    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/departements/69?rome=K2304');
    expect(screen.getByText('Sans département précis')).toBeInTheDocument();
  });

  it('dit qu’il n’y a rien plutôt qu’une liste vide', () => {
    render(<DepartementList departements={[]} href={() => '/'} />);

    expect(screen.getByText('Aucune offre ouverte.')).toBeInTheDocument();
  });
});
