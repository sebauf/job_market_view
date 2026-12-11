import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { JobProfile } from '@/lib/api';
import { JobProfileSection, trendText } from './JobProfileSection';

function profile(overrides: Partial<JobProfile> = {}): JobProfile {
  return {
    romeCode: 'M1805',
    date: '2026-12-11',
    previousDate: '2026-09-12',
    openOffers: 200,
    minSample: 30,
    belowSample: false,
    kinds: [
      {
        kind: 'skills',
        label: 'Compétences',
        filledShare: 0.75,
        items: [
          { label: 'Concevoir une application web', share: 0.5, requiredShare: 0.3, trendPoints: 4.2, inReferential: true },
          { label: 'Rédiger des tests', share: 0.25, requiredShare: 0, trendPoints: null, inReferential: false },
        ],
      },
      { kind: 'licences', label: 'Permis', filledShare: 0, items: [] },
      {
        kind: 'languages',
        label: 'Langues',
        filledShare: 0.2,
        items: [{ label: 'Anglais', share: 0.2, requiredShare: 0.1, trendPoints: -1.6, inReferential: null }],
      },
    ],
    rising: [{ kind: 'skills', kindLabel: 'Compétences', label: 'Concevoir une application web', share: 0.5, trendPoints: 4.2 }],
    referentialNotCited: ['Anglais technique'],
    ...overrides,
  };
}

describe('trendText', () => {
  it('écrit les points avec leur signe, rien sous le demi-point', () => {
    expect(trendText(4.2)).toBe('+4 pts');
    expect(trendText(-1.2)).toBe('−1 pt');
    expect(trendText(0.3)).toBeNull();
    expect(trendText(null)).toBeNull();
  });
});

describe('JobProfileSection', () => {
  it('affiche les genres renseignés, la hausse, la fiche ROME et la source datée', () => {
    render(<JobProfileSection profile={profile()} />);

    expect(screen.getByText('En hausse depuis le 12 sept.')).toBeInTheDocument();
    expect(screen.getAllByText('Concevoir une application web')).toHaveLength(2);
    expect(screen.getByText('fiche ROME')).toBeInTheDocument();
    expect(screen.getByText(/exigé 30/)).toBeInTheDocument();
    expect(screen.getByText('Langues')).toBeInTheDocument();
    expect(screen.queryByText('Permis')).not.toBeInTheDocument();
    expect(screen.getByText('Anglais technique')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'France Travail, API Offres d’emploi' })).toBeInTheDocument();
  });

  it('dit pourquoi rien n’est publié', () => {
    const { rerender } = render(<JobProfileSection profile={profile({ date: null })} />);
    expect(screen.getByText(/pas encore calculé/)).toBeInTheDocument();
    rerender(<JobProfileSection profile={profile({ belowSample: true, openOffers: 12, kinds: [] })} />);
    expect(screen.getByText(/Trop peu d’offres ouvertes \(12/)).toBeInTheDocument();
  });
});
