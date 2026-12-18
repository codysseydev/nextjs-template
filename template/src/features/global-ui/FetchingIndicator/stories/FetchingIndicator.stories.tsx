import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { FetchingIndicator } from '../FetchingIndicator';

const meta = {
  title: 'Global UI/FetchingIndicator',
  component: FetchingIndicator,
  args: { isFetching: true, label: 'Checking' },
} satisfies Meta<typeof FetchingIndicator>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Fetching: Story = {};

export const Idle: Story = { args: { isFetching: false } };
