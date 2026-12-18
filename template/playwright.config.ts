import { defineConfig } from '@playwright/test';

import { API_ROUTES } from './src/constants/apiRoutes.ts';

const apiUrl = 'http://127.0.0.1:4010';
const siteUrl = 'http://127.0.0.1:3100';

// API checks only: tests use the `request` fixture, so no browser project is defined and none is downloaded.
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: siteUrl },
  webServer: [
    {
      // A stand-in for the backend API, so the suite needs no running Laravel or Symfony app.
      command: 'node e2e/stub-api.ts',
      url: `${apiUrl}${API_ROUTES.health.status}`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'pnpm build && pnpm exec next start -p 3100 -H 127.0.0.1',
      url: siteUrl,
      env: { NEXT_PUBLIC_API_BASE_URL: apiUrl },
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
    },
  ],
});
