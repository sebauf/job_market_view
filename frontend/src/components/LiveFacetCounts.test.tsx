import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfferFacets } from '@/lib/facet-counts';
import { applyFacets, facetQueryString, LiveFacetCounts, RECOUNT_DELAY_MS } from './LiveFacetCounts';

const FACETS: OfferFacets = {
  total: 3,
  rome: { all: 9, values: [{ value: 'K2304', count: 3 }] },
  region: { all: 7, values: [{ value: '53', count: 3 }] },
  contract: { all: 5, values: [] },
  source: { all: 30, values: [{ value: 'adzuna', count: 5 }, { value: 'france_travail', count: 25 }] },
  salaryMin: { all: 4, steps: [{ step: 30000, count: 2 }] },
  salaryMax: { all: 4, steps: [{ step: 30000, count: 1 }] },
};

function Form() {
  return (
    <form>
      <LiveFacetCounts />
      <select name="region" defaultValue="">
        <option value="" data-facet="region" data-value="" data-label="Toute la France">
          Toute la France
        </option>
        <option value="53" data-facet="region" data-value="53" data-label="Bretagne">
          Bretagne
        </option>
      </select>
      <input type="checkbox" name="rome" value="K23" />
      <input type="checkbox" name="rome" value="M1805" />
      <span data-facet="rome" data-value="K23">
        0
      </span>
      <button type="submit" data-facet="total" data-format="button">
        Afficher les offres
      </button>
    </form>
  );
}

describe('facetQueryString', () => {
  it('lit le formulaire comme l’URL de /offers : codes ROME regroupés, bornes remises dans l’ordre', () => {
    const data = new FormData();
    data.append('q', ' tri ');
    data.append('rome', 'K23');
    data.append('rome', 'm1805');
    data.append('region', '');
    data.append('salaryMin', '40000');
    data.append('salaryMax', '30000');

    expect(facetQueryString(data)).toBe('?q=tri&rome=K23%2CM1805&salaryMin=30000&salaryMax=40000');
  });
});

describe('applyFacets', () => {
  it('réécrit options, nombres et bouton, et marque les choix vides', () => {
    const { container } = render(<Form />);

    applyFacets(container, FACETS);

    expect(container.querySelector('option[value="53"]')).toHaveTextContent('Bretagne · 3');
    expect(container.querySelector('option[value=""]')).toHaveTextContent('Toute la France · 7');
    expect(container.querySelector('span[data-facet="rome"]')).toHaveTextContent('3');
    expect(container.querySelector('button')).toHaveTextContent('Afficher 3 offres');
    applyFacets(container, { ...FACETS, rome: { all: 0, values: [] } });
    expect(container.querySelector('span[data-facet="rome"]')).toHaveAttribute('data-empty');
  });
});

describe('LiveFacetCounts', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response(JSON.stringify(FACETS), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('redemande les comptes une seule fois après une rafale de cases cochées', async () => {
    const { container } = render(<Form />);
    const [k23, m1805] = container.querySelectorAll<HTMLInputElement>('input[name="rome"]');

    fireEvent.click(k23);
    fireEvent.click(m1805);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RECOUNT_DELAY_MS);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/offers/facets?rome=K23%2CM1805');
    expect(container.querySelector('button')).toHaveTextContent('Afficher 3 offres');
  });

  it('garde les anciens nombres si le calcul échoue', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 502 }));
    const { container } = render(<Form />);

    fireEvent.click(container.querySelector('input[name="rome"]')!);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RECOUNT_DELAY_MS);
    });

    expect(container.querySelector('button')).toHaveTextContent('Afficher les offres');
    expect(container.querySelector('form')).not.toHaveAttribute('aria-busy');
  });
});
