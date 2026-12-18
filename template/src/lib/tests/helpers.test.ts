import { afterEach, describe, expect, it } from 'vite-plus/test';

import { seedUpdatedAt } from '@/lib/archiveSeed';
import { getCookie } from '@/lib/getCookie';
import { getErrorDigest } from '@/lib/errorDigest';
import { at } from '@/lib/testing/at';
import { withQuery } from '@/lib/withQuery';

describe('withQuery', () => {
  it('appends the defined values', () => {
    expect(
      withQuery('/api/things', { page: 2, sort: 'name', filter: undefined, archived: false }),
    ).toBe('/api/things?page=2&sort=name&archived=false');
  });

  it('returns the path alone when there is nothing to append', () => {
    expect(withQuery('/api/things')).toBe('/api/things');
    expect(withQuery('/api/things', { filter: undefined })).toBe('/api/things');
  });

  it('continues a query string the path already has', () => {
    expect(withQuery('/api/things?a=1', { b: 2 })).toBe('/api/things?a=1&b=2');
  });

  it('encodes a value', () => {
    expect(withQuery('/api/things', { q: 'a b&c' })).toBe('/api/things?q=a+b%26c');
  });
});

describe('getCookie', () => {
  afterEach(() => {
    document.cookie = 'probe=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('reads a cookie by exact name and decodes it', () => {
    document.cookie = 'probe=a%20b; path=/';

    expect(getCookie('probe')).toBe('a b');
    expect(getCookie('prob')).toBeNull();
  });

  it('returns null for an absent cookie', () => {
    expect(getCookie('absent')).toBeNull();
  });
});

describe('seedUpdatedAt', () => {
  it('stamps a fresh seed with the current time', () => {
    expect(seedUpdatedAt('fresh', 1_700_000_000_000)).toBe(1_700_000_000_000);
  });
});

describe('getErrorDigest', () => {
  it('returns the digest of a server error', () => {
    const error = Object.assign(new Error('An error occurred'), { digest: '4180002001' });

    expect(getErrorDigest(error)).toBe('4180002001');
  });

  it('returns null when there is no digest', () => {
    expect(getErrorDigest(new Error('plain'))).toBeNull();
    expect(getErrorDigest('thrown string')).toBeNull();
  });
});

describe('at', () => {
  it('returns the item and fails clearly when it is missing', () => {
    expect(at(['a', 'b'], 1)).toBe('b');
    expect(() => at([], 0)).toThrow('Expected an item at index 0, but the list has 0.');
  });
});
