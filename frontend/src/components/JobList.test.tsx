import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { JobList } from './JobList';

describe('JobList', () => {
  it('classe les métiers et mène à leur fiche', () => {
    render(
      <JobList
        recentWindowDays={7}
        jobs={[
          { romeCode: 'K2304', romeLabel: 'Agent de tri', openOffers: 1200, newOffers: 85, salary: { median: 23000, sampleSize: 400, minSampleSize: 30 } },
          { romeCode: 'D1102', romeLabel: null, openOffers: 20, newOffers: 0, salary: { median: null, sampleSize: 2, minSampleSize: 30 } },
        ]}
      />,
    );

    const links = screen.getAllByRole('link');
    expect(links[0]).toHaveAttribute('href', '/jobs/K2304');
    expect(screen.getByText(/1\s200 offres · \+85 en 7 j/)).toBeInTheDocument();
    expect(screen.getByText('D1102')).toBeInTheDocument();
    expect(screen.getByText('Effectif insuffisant')).toBeInTheDocument();
  });
});
