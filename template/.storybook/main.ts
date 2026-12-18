import type { StorybookConfig } from '@storybook/nextjs-vite';

// TOOLING-012: a Storybook build is static files anyone with the URL can read, so only NEXT_PUBLIC_* keys reach the bundle.
// `src/lib/env.ts` throws without the API address, so stories get the .env.example value unless the shell sets one.
const publicEnv = Object.fromEntries(
  Object.entries({ NEXT_PUBLIC_API_BASE_URL: 'http://localhost:8000', ...process.env })
    .filter(([key]) => key.startsWith('NEXT_PUBLIC_'))
    .map(([key, value]) => [`process.env.${key}`, JSON.stringify(value)]),
);

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-a11y'],
  framework: '@storybook/nextjs-vite',
  core: { disableTelemetry: true },
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    define: { ...viteConfig.define, ...publicEnv },
  }),
};

export default config;
