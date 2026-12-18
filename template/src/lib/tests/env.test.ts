// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

// `env.ts` reads and validates at import, so each case sets the variables, resets the module cache and imports it again.
async function loadEnv(variables: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(variables)) {
    vi.stubEnv(name, value);
  }
  return import('@/lib/env');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('env', () => {
  it('reads the three variables', async () => {
    const env = await loadEnv({
      NEXT_PUBLIC_API_BASE_URL: 'https://api.example.com',
      NEXT_PUBLIC_SITE_URL: 'https://www.example.com',
      NEXT_PUBLIC_APP_ENVIRONMENT: 'production',
    });

    expect(env.API_BASE_URL).toBe('https://api.example.com');
    expect(env.SITE_URL).toBe('https://www.example.com');
    expect(env.APP_ENVIRONMENT).toBe('production');
    expect(env.IS_PRODUCTION_SITE).toBe(true);
  });

  it('falls back to the .env.example values for the site URL and the environment', async () => {
    const env = await loadEnv({
      NEXT_PUBLIC_API_BASE_URL: 'http://localhost:8000',
      NEXT_PUBLIC_SITE_URL: undefined,
      NEXT_PUBLIC_APP_ENVIRONMENT: '',
    });

    expect(env.SITE_URL).toBe('http://localhost:3000');
    expect(env.APP_ENVIRONMENT).toBe('local');
    expect(env.IS_PRODUCTION_SITE).toBe(false);
  });

  it('drops trailing slashes so a path can be appended', async () => {
    const env = await loadEnv({ NEXT_PUBLIC_API_BASE_URL: 'http://localhost:8000//' });

    expect(env.API_BASE_URL).toBe('http://localhost:8000');
  });

  it('throws with the variable name when the API address is missing', async () => {
    await expect(loadEnv({ NEXT_PUBLIC_API_BASE_URL: undefined })).rejects.toThrow(
      'NEXT_PUBLIC_API_BASE_URL',
    );
  });

  it('throws when the API address is not an http URL', async () => {
    await expect(loadEnv({ NEXT_PUBLIC_API_BASE_URL: 'ftp://example.com' })).rejects.toThrow(
      'NEXT_PUBLIC_API_BASE_URL',
    );
  });

  it('throws when the environment is not one of the three names', async () => {
    await expect(
      loadEnv({
        NEXT_PUBLIC_API_BASE_URL: 'http://localhost:8000',
        NEXT_PUBLIC_APP_ENVIRONMENT: 'prod',
      }),
    ).rejects.toThrow('NEXT_PUBLIC_APP_ENVIRONMENT');
  });
});
