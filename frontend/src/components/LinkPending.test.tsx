import { render, screen } from '@testing-library/react';
import Link from 'next/link';
import { describe, expect, it } from 'vitest';
import { linkMock } from '@/testing/link-mock';
import { LinkPending } from './LinkPending';

describe('LinkPending', () => {
  it('au repos : n’affiche que son contenu de repos, le lien n’est pas occupé', () => {
    const { container } = render(
      <Link href="/offers?page=2">
        <LinkPending idle="2" />
      </Link>,
    );

    expect(screen.getByRole('link', { name: '2' })).not.toHaveAttribute('aria-busy');
    expect(container.querySelector('.loading-spinner')).toBeNull();
  });

  it('navigation en attente : la roue remplace le contenu de repos et le lien passe aria-busy', () => {
    linkMock.__setPending(true);
    const { container } = render(
      <Link href="/offers?page=2">
        Page suivante
        <LinkPending idle="→" />
      </Link>,
    );

    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('aria-busy', 'true');
    expect(link).not.toHaveTextContent('→');
    expect(container.querySelector('.loading-spinner')).not.toBeNull();
  });

  it('retire aria-busy quand la navigation se termine', () => {
    linkMock.__setPending(true);
    const { rerender } = render(
      <Link href="/jobs">
        Métiers
        <LinkPending />
      </Link>,
    );
    expect(screen.getByRole('link')).toHaveAttribute('aria-busy', 'true');

    linkMock.__setPending(false);
    rerender(
      <Link href="/jobs">
        Métiers
        <LinkPending />
      </Link>,
    );

    expect(screen.getByRole('link')).not.toHaveAttribute('aria-busy');
  });
});
