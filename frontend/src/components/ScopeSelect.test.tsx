import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { navigationMock } from '@/testing/navigation-mock';
import { ScopeSelect } from './ScopeSelect';

const REGIONS = [
  { code: '53', name: 'Bretagne' },
  { code: '11', name: 'Île-de-France' },
];

describe('ScopeSelect', () => {
  it('recharge la page courante sur la région choisie', async () => {
    navigationMock.__setPathname('/jobs');
    render(<ScopeSelect regions={REGIONS} value={null} />);

    await userEvent.selectOptions(screen.getByRole('combobox'), 'Bretagne');

    expect(navigationMock.__router.push).toHaveBeenCalledWith('/jobs?region=53');
  });

  it('revient à la France entière', async () => {
    render(<ScopeSelect regions={REGIONS} value="53" />);

    await userEvent.selectOptions(screen.getByRole('combobox'), 'Toute la France');

    expect(navigationMock.__router.push).toHaveBeenCalledWith('/');
  });
});
