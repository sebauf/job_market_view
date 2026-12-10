import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { parseOfferListParams } from '@/lib/search-params';
import { OfferFilters } from './OfferFilters';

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

function renderFilters(raw: Record<string, string | string[]> = {}) {
  return render(<OfferFilters params={parseOfferListParams(raw)} filters={FILTERS} tree={TREE} />);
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
});
