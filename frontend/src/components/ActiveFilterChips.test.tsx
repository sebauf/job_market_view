import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { parseOfferListParams } from '@/lib/search-params';
import { ActiveFilterChips, salaryRangeLabel } from './ActiveFilterChips';

const LABELS = new Map([
  ['K23', 'Propreté et environnement urbain'],
  ['M1805', 'Études et développement informatique'],
]);

describe('ActiveFilterChips', () => {
  it('ne montre rien sans filtre avancé', () => {
    const { container } = render(<ActiveFilterChips params={parseOfferListParams({ q: 'tri' })} labels={LABELS} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('une puce par filtre, chacune menant à la même recherche sans elle', () => {
    render(
      <ActiveFilterChips
        params={parseOfferListParams({ q: 'tri', rome: 'K23,M1805', salaryMin: '30000', page: '4' })}
        labels={LABELS}
      />,
    );

    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.textContent?.replace(/\u202f|\u00a0/g, ' '))).toEqual([
      'Propreté et environnement urbain×(retirer ce filtre)',
      'Études et développement informatique×(retirer ce filtre)',
      '30 000 € et plus×(retirer ce filtre)',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/offers?q=tri&rome=M1805&salaryMin=30000',
      '/offers?q=tri&rome=K23&salaryMin=30000',
      '/offers?q=tri&rome=K23%2CM1805',
    ]);
  });

  it('montre le code quand le libellé est inconnu', () => {
    render(<ActiveFilterChips params={parseOfferListParams({ rome: 'H' })} labels={LABELS} />);

    expect(screen.getByRole('link')).toHaveTextContent(/^H×/);
  });
});

describe('salaryRangeLabel', () => {
  it.each([
    [30000, 45000, '30 000 € – 45 000 €'],
    [30000, null, '30 000 € et plus'],
    [null, 45000, 'jusqu’à 45 000 €'],
    [null, null, null],
  ])('%p – %p → %p', (min, max, expected) => {
    expect(salaryRangeLabel(min, max)?.replace(/ | /g, ' ') ?? null).toBe(expected);
  });

  it('retire la source d’un toucher', () => {
    render(<ActiveFilterChips params={parseOfferListParams({ q: 'tri', source: 'adzuna' })} labels={LABELS} />);

    expect(screen.getByRole('link', { name: /Source : Adzuna/ })).toHaveAttribute('href', '/offers?q=tri');
  });
});
