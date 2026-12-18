import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { fn } from 'storybook/test';

import { HealthStatusPanel } from '../components/HealthStatusPanel';

const meta = {
  title: 'Features/Health/HealthStatusPanel',
  component: HealthStatusPanel,
  args: {
    health: { app: 'Orders API', environment: 'production', database_reachable: true },
    isFetching: false,
    errorMessage: null,
    isDetailsOpen: false,
    onCheckAgain: fn(),
    onToggleDetails: fn(),
  },
} satisfies Meta<typeof HealthStatusPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Healthy: Story = {};

export const DatabaseUnreachable: Story = {
  args: { health: { app: 'Orders API', environment: 'production', database_reachable: false } },
};

export const Checking: Story = { args: { isFetching: true } };

export const CheckFailed: Story = {
  args: { errorMessage: 'The server could not be reached. Check your connection and try again.' },
};

export const DetailsOpen: Story = { args: { isDetailsOpen: true } };
