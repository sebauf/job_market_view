import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { JobSheet } from '@/lib/api';
import { JobSheetSection, VISIBLE_SKILLS } from './JobSheetSection';

function sheet(overrides: Partial<JobSheet> = {}): JobSheet {
  return {
    code: 'M1805',
    label: 'Développeur / Développeuse informatique',
    definition: 'Conçoit des applications.\nRéalise les tests.',
    access: 'Bac + 2 à Bac + 5 en informatique.',
    appellations: ['Développeur IOT', 'Programmeur'],
    executive: true,
    regulated: false,
    transitions: ['Transition numérique'],
    detailed: true,
    skills: ['Concevoir une application web'],
    workContexts: [{ category: 'CONDITIONS_TRAVAIL', label: 'Conditions de travail', items: ['Possibilité de télétravail'] }],
    interests: ["J'ai le souci du détail"],
    themes: [],
    updatedAt: '2026-12-11T02:40:00.000Z',
    ...overrides,
  };
}

describe('JobSheetSection', () => {
  it('affiche définition en paragraphes, badges, compétences et contextes', () => {
    render(<JobSheetSection sheet={sheet()} />);

    expect(screen.getByText('Conçoit des applications.')).toBeInTheDocument();
    expect(screen.getByText('Réalise les tests.')).toBeInTheDocument();
    expect(screen.getByText('Emploi cadre')).toBeInTheDocument();
    expect(screen.getByText('Transition numérique')).toBeInTheDocument();
    expect(screen.queryByText('Accès réglementé')).not.toBeInTheDocument();
    expect(screen.getByText('Concevoir une application web')).toBeInTheDocument();
    expect(screen.getByText('Conditions de travail')).toBeInTheDocument();
    expect(screen.getByText('Autres intitulés (2)')).toBeInTheDocument();
  });

  it('replie les compétences au-delà des premières', () => {
    const skills = Array.from({ length: VISIBLE_SKILLS + 3 }, (_, index) => `Compétence ${index}`);
    render(<JobSheetSection sheet={sheet({ skills })} />);

    expect(screen.getByText('3 autres')).toBeInTheDocument();
  });

  it('le dit quand la fiche n’est pas encore détaillée', () => {
    render(<JobSheetSection sheet={sheet({ detailed: false, skills: [], workContexts: [] })} />);

    expect(screen.getByText(/pas encore détaillée/)).toBeInTheDocument();
    expect(screen.queryByText('Compétences principales')).not.toBeInTheDocument();
  });

  it('cite la source ROME avec la date de lecture', () => {
    render(<JobSheetSection sheet={sheet()} />);

    expect(screen.getByRole('link', { name: 'France Travail, ROME 4.0' })).toHaveAttribute('href', expect.stringContaining('data.gouv.fr'));
    expect(screen.getByText(/fiche lue le/)).toBeInTheDocument();
  });
});
