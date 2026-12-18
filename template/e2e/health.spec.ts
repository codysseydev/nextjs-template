import { expect, test } from '@playwright/test';

const API_URL = 'http://127.0.0.1:4010';

test('the stub API serves the health report of the backends', async ({ request }) => {
  const response = await request.get(`${API_URL}/api/health/status`);
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({
    data: { app: 'Stub API', environment: 'testing', database_reachable: true },
  });
});

test('the health page renders the report the server read from the API', async ({ request }) => {
  const response = await request.get('/health');
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain('API health');
  expect(html).toContain('Stub API on testing: database reachable');
  expect(html).toContain('Check again');
  expect(html.match(/<main/g)).toHaveLength(1);
});

test('the health page asks search engines not to index it', async ({ request }) => {
  const html = await (await request.get('/health')).text();
  expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"/);
});

test('the home page sends visitors to the health page', async ({ request }) => {
  const response = await request.get('/', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers()['location']).toBe('/health');
});

test('a build that is not production blocks crawlers', async ({ request }) => {
  const response = await request.get('/robots.txt');
  expect(response.status()).toBe(200);
  expect(await response.text()).toContain('Disallow: /');
});

test('the app answers with its security headers', async ({ request }) => {
  const response = await request.get('/health');
  expect(response.status()).toBe(200);
  const csp = response.headers()['content-security-policy'];
  expect(csp).toContain("connect-src 'self' http://127.0.0.1:4010");
  expect(csp).not.toContain('unsafe-eval');
  expect(csp).toContain('upgrade-insecure-requests');
  expect(response.headers()['x-content-type-options']).toBe('nosniff');
});
