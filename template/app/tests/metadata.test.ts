// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  generateRobotsMetadata,
  generateRobotsTxt,
  generateStaticPageMetadata,
} from '@/lib/metadata';

describe('generateStaticPageMetadata', () => {
  it('sets the title, the description and the canonical path', () => {
    expect(
      generateStaticPageMetadata({
        title: 'Pricing',
        description: 'What it costs.',
        path: '/pricing',
      }),
    ).toEqual({
      title: 'Pricing',
      description: 'What it costs.',
      alternates: { canonical: '/pricing' },
    });
  });

  it('marks a page noindex on request', () => {
    const metadata = generateStaticPageMetadata({
      title: 'Status',
      description: 'd',
      path: '/status',
      noindex: true,
    });

    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});

// UI-060: a build that is not the production site is noindex, and robots.txt disallows everything.
describe('robots', () => {
  it('allows indexing on the production site', () => {
    expect(generateRobotsMetadata(true)).toEqual({ index: true, follow: true });
    expect(generateRobotsTxt(true)).toEqual({ rules: { userAgent: '*', allow: '/' } });
  });

  it('blocks indexing on any other build', () => {
    expect(generateRobotsMetadata(false)).toEqual({ index: false, follow: false });
    expect(generateRobotsTxt(false)).toEqual({ rules: { userAgent: '*', disallow: '/' } });
  });
});

describe('the robots.txt route and the layout', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function load(environment: string) {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_APP_ENVIRONMENT', environment);
    const [{ default: robots }, { metadata }] = await Promise.all([
      import('../robots'),
      import('../layout'),
    ]);
    return { robots: robots(), layoutRobots: metadata.robots };
  }

  it('follows the production flag for production', async () => {
    const { robots, layoutRobots } = await load('production');

    expect(robots).toEqual({ rules: { userAgent: '*', allow: '/' } });
    expect(layoutRobots).toEqual({ index: true, follow: true });
  });

  it('follows the production flag for staging', async () => {
    const { robots, layoutRobots } = await load('staging');

    expect(robots).toEqual({ rules: { userAgent: '*', disallow: '/' } });
    expect(layoutRobots).toEqual({ index: false, follow: false });
  });
});
