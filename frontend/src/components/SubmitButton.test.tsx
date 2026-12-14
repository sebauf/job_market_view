import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SubmitButton } from './SubmitButton';

/**
 * Envoi natif d'un formulaire : l'événement `submit` tel que le navigateur
 * l'émet, avec le bouton qui a envoyé (`submitter`). Émis à la main plutôt
 * que par `requestSubmit`, que jsdom n'implémente pas jusqu'au chargement
 * de la page suivante.
 */
function submitWith(button: HTMLElement) {
  act(() => {
    const event = new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: button });
    (button as HTMLButtonElement).form?.dispatchEvent(event);
  });
  // Le bouton attend la fin de la propagation (setTimeout 0) avant de s'allumer.
  act(() => {
    vi.runAllTimers();
  });
}

describe('SubmitButton', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('au repos : bouton d’envoi ordinaire, sans roue ni aria-busy', () => {
    const { container } = render(
      <form>
        <SubmitButton pendingLabel="Recherche…">Rechercher</SubmitButton>
      </form>,
    );

    const button = screen.getByRole('button', { name: 'Rechercher' });
    expect(button).toHaveAttribute('type', 'submit');
    expect(button).not.toHaveAttribute('aria-busy');
    expect(container.querySelector('.loading-spinner')).toBeNull();
  });

  it('après l’envoi natif : roue, libellé d’attente et aria-busy', () => {
    const { container } = render(
      <form method="get" action="/offers">
        <SubmitButton pendingLabel="Recherche…">Rechercher</SubmitButton>
      </form>,
    );

    submitWith(screen.getByRole('button', { name: 'Rechercher' }));

    const button = screen.getByRole('button', { name: 'Recherche…' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('.loading-spinner')).not.toBeNull();
  });

  it('sans pendingLabel, garde son libellé et ajoute la roue', () => {
    render(
      <form>
        <SubmitButton>Afficher 42 offres</SubmitButton>
      </form>,
    );

    submitWith(screen.getByRole('button'));

    expect(screen.getByRole('button', { name: 'Afficher 42 offres' })).toHaveAttribute('aria-busy', 'true');
  });

  it('ne s’allume que si c’est lui qui a envoyé le formulaire', () => {
    render(
      <form>
        <SubmitButton>Rechercher</SubmitButton>
        <SubmitButton>Afficher les offres</SubmitButton>
      </form>,
    );

    submitWith(screen.getByRole('button', { name: 'Afficher les offres' }));

    expect(screen.getByRole('button', { name: 'Rechercher' })).not.toHaveAttribute('aria-busy');
    expect(screen.getByRole('button', { name: 'Afficher les offres' })).toHaveAttribute('aria-busy', 'true');
  });

  it('reste au repos si l’envoi est annulé (Server Action, validation)', () => {
    render(
      <form onSubmit={(event) => event.preventDefault()}>
        <SubmitButton>Déconnexion</SubmitButton>
      </form>,
    );

    submitWith(screen.getByRole('button'));

    expect(screen.getByRole('button')).not.toHaveAttribute('aria-busy');
  });

  it('revient au repos quand la page ressort du cache du navigateur (retour arrière)', () => {
    render(
      <form>
        <SubmitButton pendingLabel="Analyse…">Demander</SubmitButton>
      </form>,
    );
    submitWith(screen.getByRole('button'));
    expect(screen.getByRole('button')).toHaveTextContent('Analyse…');

    act(() => {
      const event = new Event('pageshow') as PageTransitionEvent;
      Object.defineProperty(event, 'persisted', { value: true });
      window.dispatchEvent(event);
    });

    expect(screen.getByRole('button', { name: 'Demander' })).not.toHaveAttribute('aria-busy');
  });
});
