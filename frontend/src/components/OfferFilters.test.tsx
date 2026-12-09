import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { parseOfferListParams } from '@/lib/search-params';
import { OfferFilters } from './OfferFilters';

const FILTERS = {
  dataAsOf: null,
  regions: [{ code: '53', name: 'Bretagne' }],
  contracts: [{ category: 'cdi', label: 'CDI' }],
};

describe('OfferFilters', () => {
  it('pré-remplit la recherche en cours et propose les valeurs du backend', () => {
    render(<OfferFilters params={parseOfferListParams({ q: 'boulanger', region: '53' })} filters={FILTERS} />);

    expect(screen.getByRole('searchbox')).toHaveValue('boulanger');
    expect(screen.getByRole('option', { name: 'Bretagne' })).toHaveProperty('selected', true);
    expect(screen.getByRole('option', { name: 'CDI' })).toBeInTheDocument();
  });

  it('garde le métier choisi dans un champ caché', () => {
    const { container } = render(<OfferFilters params={parseOfferListParams({ rome: 'K2304' })} filters={FILTERS} />);

    expect(container.querySelector('input[type="hidden"][name="rome"]')).toHaveValue('K2304');
  });
});
