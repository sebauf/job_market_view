import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SourceNote } from './SourceNote';

describe('SourceNote', () => {
  it('cite France Travail par défaut, avec la date des données', () => {
    render(<SourceNote dataAsOf="2026-12-09T02:00:00.000Z" />);

    expect(screen.getByRole('link', { name: 'France Travail, API Offres d’emploi' })).toBeInTheDocument();
    expect(screen.getByText(/données du/)).toBeInTheDocument();
  });

  it('cite chaque source montrée, liée à son site', () => {
    render(<SourceNote dataAsOf={null} sources={['france_travail', 'adzuna', 'choisir_le_service_public']} />);

    expect(screen.getByText(/^Sources :/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Adzuna' })).toHaveAttribute('href', 'https://www.adzuna.fr');
    expect(screen.getByRole('link', { name: /Choisir le service public/ })).toBeInTheDocument();
  });
});
