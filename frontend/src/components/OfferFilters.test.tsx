import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { OfferFacets } from '@/lib/facet-counts';
import { parseOfferListParams } from '@/lib/search-params';
import { applyFacets } from './LiveFacetCounts';
import { OfferFilters, salaryChoices } from './OfferFilters';

const FILTERS = {
  dataAsOf: null,
  regions: [{ code: '53', name: 'Bretagne' }],
  contracts: [{ category: 'cdi', label: 'CDI' }],
  salarySteps: [25000, 30000, 40000],
};

const TREE = {
  grandDomains: [
    {
      code: 'K',
      label: 'Services à la personne et à la collectivité',
      openOffers: 95,
      domains: [
        {
          code: 'K23',
          label: 'Propreté et environnement urbain',
          openOffers: 95,
          jobs: [
            { code: 'K2303', label: 'Nettoyage des espaces urbains', openOffers: 15 },
            { code: 'K2304', label: 'Revalorisation de produits industriels', openOffers: 80 },
          ],
        },
      ],
    },
    {
      code: 'M',
      label: 'Support à l’entreprise',
      openOffers: 7,
      domains: [
        {
          code: 'M18',
          label: 'Systèmes d’information et de télécommunication',
          openOffers: 7,
          jobs: [{ code: 'M1805', label: 'Études et développement informatique', openOffers: 7 }],
        },
      ],
    },
  ],
};

const FACETS: OfferFacets = {
  total: 42,
  rome: { all: 60, values: [{ value: 'K2303', count: 0 }, { value: 'K2304', count: 40 }, { value: 'M1805', count: 6 }] },
  region: { all: 50, values: [{ value: '53', count: 42 }] },
  contract: { all: 45, values: [{ value: 'cdi', count: 42 }] },
  source: { all: 30, values: [{ value: 'adzuna', count: 5 }, { value: 'france_travail', count: 25 }] },
  salaryMin: { all: 48, steps: [{ step: 25000, count: 30 }, { step: 30000, count: 20 }, { step: 40000, count: 5 }] },
  salaryMax: { all: 48, steps: [{ step: 25000, count: 9 }, { step: 30000, count: 25 }, { step: 40000, count: 44 }] },
};

function renderFilters(raw: Record<string, string | string[]> = {}, facets: OfferFacets | null = null) {
  return render(<OfferFilters params={parseOfferListParams(raw)} filters={FILTERS} tree={TREE} facets={facets} />);
}

function sheet(container: HTMLElement): HTMLElement {
  return container.querySelector('[popover]') as HTMLElement;
}

describe('OfferFilters', () => {
  it('pré-remplit la recherche en cours et propose les valeurs du backend', () => {
    renderFilters({ q: 'boulanger', region: '53' });

    expect(screen.getByRole('searchbox')).toHaveValue('boulanger');
    expect(screen.getByRole('option', { name: 'Bretagne' })).toHaveProperty('selected', true);
    expect(screen.getByRole('option', { name: 'CDI' })).toBeInTheDocument();
  });

  it('ouvre le panneau du bas par un bouton natif, sans JavaScript', () => {
    const { container } = renderFilters();

    const button = screen.getByRole('button', { name: /^Filtres/ });
    expect(button).toHaveAttribute('popovertarget', sheet(container).id);
    // Le panneau est dans le formulaire : ses champs partent avec la recherche.
    expect(sheet(container).closest('form')).not.toBeNull();
  });

  it('affiche le nombre de filtres avancés actifs sur le bouton', () => {
    renderFilters({ rome: ['K23', 'M1805'], salaryMin: '30000' });

    expect(screen.getByRole('button', { name: /^Filtres/ })).toHaveTextContent('Filtres3 actifs');
  });

  it('propose une case par niveau, chacune envoyant son code ROME', () => {
    const { container } = renderFilters();

    const values = [...sheet(container).querySelectorAll<HTMLInputElement>('input[name="rome"]')].map((box) => box.value);
    expect(values).toEqual(['K', 'K23', 'K2303', 'K2304', 'M', 'M18', 'M1805']);
  });

  it('coche la sélection en cours et ouvre les niveaux qui la contiennent', () => {
    const { container } = renderFilters({ rome: 'K2304' });

    expect(container.querySelector<HTMLInputElement>('input[value="K2304"]')?.checked).toBe(true);
    expect(container.querySelector<HTMLInputElement>('input[value="K23"]')?.checked).toBe(false);
    const [grandK, domainK23, grandM] = [...container.querySelectorAll('details')];
    expect(grandK).toHaveAttribute('open');
    expect(domainK23).toHaveAttribute('open');
    expect(grandM).not.toHaveAttribute('open');
  });

  it('nomme la case d’un niveau pour les lecteurs d’écran', () => {
    renderFilters();

    expect(screen.getByRole('checkbox', { name: 'Tout « Propreté et environnement urbain »' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Nettoyage des espaces urbains/ })).toBeInTheDocument();
  });

  it('propose les paliers de salaire et garde la fourchette choisie', () => {
    const { container } = renderFilters({ salaryMin: '30000', salaryMax: '40000' });

    const min = within(sheet(container)).getByRole('combobox', { name: /Au moins/ });
    const max = within(sheet(container)).getByRole('combobox', { name: /Au plus/ });
    expect(min).toHaveValue('30000');
    expect(max).toHaveValue('40000');
    expect(within(min).getAllByRole('option')).toHaveLength(FILTERS.salarySteps.length + 1);
  });

  it('« Effacer » garde texte, région et contrat mais retire métiers et salaire', () => {
    renderFilters({ q: 'tri', region: '53', rome: 'K23', salaryMin: '30000' });

    expect(screen.getByRole('link', { name: 'Effacer' })).toHaveAttribute('href', '/offers?q=tri&region=53');
  });

  it('affiche pour chaque choix le nombre d’offres qu’il donnerait', () => {
    const { container } = renderFilters({ region: '53' }, FACETS);

    expect(screen.getByRole('option', { name: 'Toute la France · 50' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Bretagne · 42' })).toHaveProperty('selected', true);
    expect(screen.getByRole('option', { name: 'CDI · 42' })).toBeInTheDocument();
    const min = within(sheet(container)).getByRole('combobox', { name: /Au moins/ });
    expect(within(min).getByRole('option', { name: /30\s000\s€ · 20/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Afficher 42 offres' })).toBeInTheDocument();
  });

  it('additionne les métiers d’un domaine et estompe un choix sans offre', () => {
    const { container } = renderFilters({}, FACETS);

    const count = (code: string) => container.querySelector(`[data-facet="rome"][data-value="${code}"]`);
    expect(count('K')).toHaveTextContent('40');
    expect(count('K23')).toHaveTextContent('40');
    expect(count('M')).toHaveTextContent('6');
    expect(count('K2303')).toHaveAttribute('data-empty');
    expect(count('K2304')).not.toHaveAttribute('data-empty');
  });

  it('sans comptes, garde les effectifs de l’arbre et des listes sans nombre', () => {
    const { container } = renderFilters();

    expect(screen.getByRole('option', { name: 'Bretagne' })).toBeInTheDocument();
    expect(container.querySelector('[data-facet="rome"][data-value="K"]')).toHaveTextContent('95');
    expect(screen.getByRole('button', { name: 'Afficher les offres' })).toBeInTheDocument();
  });

  it('prévoit une roue dans le titre du panneau, affichée par le CSS pendant le recalcul des nombres', () => {
    const { container } = renderFilters({}, FACETS);

    const indicator = within(sheet(container)).getByRole('heading', { name: 'Filtres avancés' }).querySelector('.facet-recount-indicator');
    expect(indicator?.querySelector('.loading-spinner')).not.toBeNull();
  });

  it('les comptes en direct réécrivent le libellé du bouton sans toucher à sa roue', () => {
    const { container } = renderFilters({}, FACETS);
    const button = screen.getByRole('button', { name: 'Afficher 42 offres' });

    applyFacets(container, { ...FACETS, total: 3 });

    // Même élément : le texte vit dans un <span data-facet>, la roue reste un enfant du bouton géré par React.
    expect(button).toHaveAccessibleName('Afficher 3 offres');
    expect(button.querySelector('[data-facet="total"]')).toHaveTextContent('Afficher 3 offres');
  });
});

describe('salaryChoices', () => {
  it('garde une borne hors paliers, à sa place', () => {
    expect(salaryChoices([30_000, 40_000, 50_000], 45_000)).toEqual([30_000, 40_000, 45_000, 50_000]);
  });

  it('ne double pas un palier existant', () => {
    expect(salaryChoices([30_000, 40_000], 40_000)).toEqual([30_000, 40_000]);
    expect(salaryChoices([30_000], null)).toEqual([30_000]);
  });
});
