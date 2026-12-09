import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RegionList } from './RegionList';

const SALARY = { median: 27000, sampleSize: 50, minSampleSize: 30 };

describe('RegionList', () => {
  it('relie chaque région à ses offres, sauf le groupe sans région', () => {
    render(
      <RegionList
        offersHref={(code) => `/offers?region=${code}`}
        regions={[
          { regionCode: '11', regionName: 'Île-de-France', openOffers: 900, salary: SALARY },
          { regionCode: null, regionName: 'Sans région précise', openOffers: 10, salary: SALARY },
        ]}
      />,
    );

    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/offers?region=11');
    expect(screen.getByText('Sans région précise')).toBeInTheDocument();
  });
});
