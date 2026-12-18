import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { createTestQueryClient } from '@/lib/testing/createTestQueryClient';

import { Health } from '../Health';
import { healthActions } from '../store/health.store';
import type { HealthStatus } from '../types/health.types';

const fetchHealthMock = vi.hoisted(() => vi.fn());

vi.mock('../services/health.service', () => ({ healthService: { fetchHealth: fetchHealthMock } }));

const seed: HealthStatus = { app: 'Orders API', environment: 'testing', database_reachable: true };

function renderHealth() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Health initialHealth={seed} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchHealthMock.mockReset();
  healthActions.viewLeft();
});

describe('Health', () => {
  it('shows the server report as one sentence without fetching again', () => {
    renderHealth();

    expect(screen.getByRole('heading', { level: 1, name: 'API health' })).toBeInTheDocument();
    expect(screen.getByText('Orders API on testing: database reachable')).toBeInTheDocument();
    expect(fetchHealthMock).not.toHaveBeenCalled();
  });

  it('shows the new report after Check again', async () => {
    const user = userEvent.setup();
    fetchHealthMock.mockResolvedValue({ ...seed, database_reachable: false });
    renderHealth();

    await user.click(screen.getByRole('button', { name: 'Check again' }));

    expect(
      await screen.findByText('Orders API on testing: database unreachable'),
    ).toBeInTheDocument();
    expect(fetchHealthMock).toHaveBeenCalledTimes(1);
  });

  it('announces that it is checking while the request runs', async () => {
    const user = userEvent.setup();
    fetchHealthMock.mockReturnValue(new Promise(() => undefined));
    renderHealth();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    await user.click(screen.getByRole('button', { name: 'Check again' }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Checking...');
    });
  });

  it('shows the error from a failed check instead of the old report', async () => {
    const user = userEvent.setup();
    fetchHealthMock.mockRejectedValue(
      new Error('The server could not be reached. Check your connection and try again.'),
    );
    renderHealth();

    await user.click(screen.getByRole('button', { name: 'Check again' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The server could not be reached. Check your connection and try again.',
    );
    expect(screen.queryByText('Orders API on testing: database reachable')).not.toBeInTheDocument();
  });

  it('shows and hides the details', async () => {
    const user = userEvent.setup();
    renderHealth();
    const toggle = screen.getByRole('button', { name: 'Show details' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);

    expect(screen.getByRole('button', { name: 'Hide details' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByText('Environment')).toBeInTheDocument();
    expect(screen.getByText('Reachable')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hide details' }));

    expect(screen.queryByText('Environment')).not.toBeInTheDocument();
  });
});
