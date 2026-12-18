import * as z from 'zod';

// The only reader of `process.env` in src/ and app/ (DATA-042). Each NEXT_PUBLIC_* variable is read with its literal
// name, because Next.js inlines literal reads only.
const httpUrl = z.url({ protocol: /^https?$/ });

const envSchema = z.object({
  // The backend API. No default: a missing value fails with its name.
  API_BASE_URL: httpUrl.transform((value) => value.replace(/\/+$/, '')),
  // The public URL of this frontend. The default is the value of .env.example, so a build without it still works.
  SITE_URL: httpUrl.transform((value) => value.replace(/\/+$/, '')),
  APP_ENVIRONMENT: z.enum(['local', 'staging', 'production']),
});

// An empty variable counts as missing, so `KEY=` in a .env file falls back like an absent one.
function present(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === '' ? undefined : value.trim();
}

const parsed = envSchema.safeParse({
  API_BASE_URL: present(process.env.NEXT_PUBLIC_API_BASE_URL),
  SITE_URL: present(process.env.NEXT_PUBLIC_SITE_URL) ?? 'http://localhost:3000',
  APP_ENVIRONMENT: present(process.env.NEXT_PUBLIC_APP_ENVIRONMENT) ?? 'local',
});

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `NEXT_PUBLIC_${String(issue.path[0])}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid environment. Copy .env.example to .env.local and fix: ${problems}`);
}

export const API_BASE_URL = parsed.data.API_BASE_URL;
export const SITE_URL = parsed.data.SITE_URL;
export const APP_ENVIRONMENT = parsed.data.APP_ENVIRONMENT;
// The one production flag: every noindex and robots.txt decision reads it (UI-060).
export const IS_PRODUCTION_SITE = APP_ENVIRONMENT === 'production';
