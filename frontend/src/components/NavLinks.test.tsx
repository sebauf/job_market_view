import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { navigationMock } from '@/testing/navigation-mock';
import { NavLinks } from './NavLinks';

/** Chaque lien est rendu deux fois (barre desktop + barre mobile), d'où les `getAllBy*`. */
function activeLabels(): string[] {
  return screen
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.textContent?.trim() ?? '');
}

function renderAt(pathname: string) {
  navigationMock.__setPathname(pathname);
  render(<NavLinks />);
}

describe('NavLinks', () => {
  it('rend les cinq onglets, en desktop et en mobile', () => {
    renderAt('/');

    expect(screen.getAllByRole('link')).toHaveLength(10);
  });

  it.each([
    ['/', 'Accueil'],
    ['/offers', 'Offres'],
    ['/offers/201ABCD', 'Offres'],
    ['/jobs/K2304', 'Métiers'],
    ['/regions', 'Régions'],
    ['/departements/69', 'Départements'],
  ])('marque %s comme relevant de « %s »', (pathname, label) => {
    renderAt(pathname);

    expect(activeLabels()).toEqual([label, label]);
  });

  it('ne confond pas un préfixe avec une rubrique', () => {
    renderAt('/offersX');

    expect(activeLabels()).toEqual([]);
  });
});
