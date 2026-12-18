import type { Meta, StoryObj } from '@storybook/nextjs-vite';

import { ErrorState } from '../ErrorState';

const meta = {
  title: 'Global UI/ErrorState',
  component: ErrorState,
} satisfies Meta<typeof ErrorState>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Page: Story = {};

export const Inline: Story = {
  args: {
    variant: 'inline',
    message: 'The server could not be reached. Check your connection and try again.',
  },
};
