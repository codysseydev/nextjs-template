import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { fn } from 'storybook/test';

import { Button } from '../Button';

const meta = {
  title: 'Global UI/Button',
  component: Button,
  args: { children: 'Check again', onClick: fn() },
} satisfies Meta<typeof Button>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Primary: Story = {};

export const Secondary: Story = { args: { variant: 'secondary', children: 'Show details' } };

export const Disabled: Story = { args: { disabled: true } };
