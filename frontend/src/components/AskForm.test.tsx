import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { parseAskParams } from '@/lib/search-params';
import { AskForm } from './AskForm';

describe('AskForm', () => {
  it('envoie la question à /offers/ask, sans bandeau avant la première demande', () => {
    render(<AskForm ask={parseAskParams({})} />);

    expect(screen.getByRole('searchbox').closest('form')?.getAttribute('action')).toBe('/offers/ask');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('rappelle la question et dit d’où viennent les filtres', () => {
    render(<AskForm ask={parseAskParams({ asked: 'CDI à Lyon' })} />);

    expect(screen.getByRole('searchbox')).toHaveValue('CDI à Lyon');
    expect(screen.getByRole('status')).toHaveTextContent('Filtres déduits de votre demande');
  });

  it.each([
    ['ASSISTANT_DISABLED', 'n’est pas activée'],
    ['INVALID_QUESTION', '300 caractères'],
    ['ASSISTANT_UNAVAILABLE', 'Réessayez'],
  ])('explique l’échec %s', (code, message) => {
    render(<AskForm ask={parseAskParams({ asked: 'x', askError: code })} />);

    expect(screen.getByRole('status')).toHaveTextContent(message);
  });
});

describe('parseAskParams', () => {
  it('ignore un code d’erreur mal formé et tronque la question', () => {
    expect(parseAskParams({ asked: 'a'.repeat(400), askError: '<script>' })).toEqual({
      question: 'a'.repeat(300),
      error: null,
    });
  });
});
