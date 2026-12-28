// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';

import {
  checkBudget,
  formatBaseline,
  parseBaseline,
  WORKER_GZIP_LIMIT_BYTES,
} from '../sizeBudget.ts';
import type { SizeMeasurement } from '../sizeBudget.ts';

const BASELINE: SizeMeasurement = {
  clientLargestChunkBytes: 200_000,
  workerBytes: 4_000_000,
  workerGzipBytes: 1_000_000,
};

describe('checkBudget', () => {
  it('passes a build equal to the baseline', () => {
    expect(checkBudget(BASELINE, BASELINE).failures).toEqual([]);
  });

  it('passes growth up to 5% and fails past it, per value', () => {
    const atLimit = { ...BASELINE, clientLargestChunkBytes: 210_000, workerGzipBytes: 1_050_000 };
    expect(checkBudget(atLimit, BASELINE).failures).toEqual([]);

    const pastClient = { ...BASELINE, clientLargestChunkBytes: 210_001 };
    expect(checkBudget(pastClient, BASELINE).failures).toEqual([expect.stringContaining('CF-008')]);

    const pastWorker = { ...BASELINE, workerGzipBytes: 1_050_001 };
    expect(checkBudget(pastWorker, BASELINE).failures).toEqual([expect.stringContaining('CF-024')]);
  });

  it('does not fail on a raw Worker size that grew, since only gzip is budgeted', () => {
    expect(checkBudget({ ...BASELINE, workerBytes: 9_000_000 }, BASELINE).failures).toEqual([]);
  });

  it('fails a Worker gzip size over 8 MiB even when the baseline is that large', () => {
    const large = { ...BASELINE, workerGzipBytes: WORKER_GZIP_LIMIT_BYTES + 1 };
    const { failures } = checkBudget(large, large);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('8192.00 KiB');
  });

  it('fails when the baseline is missing', () => {
    const { failures } = checkBudget(BASELINE, null);
    expect(failures).toEqual([expect.stringContaining('size-budget.baseline.json is missing')]);
  });
});

describe('parseBaseline', () => {
  it('reads what formatBaseline writes', () => {
    expect(parseBaseline(formatBaseline(BASELINE))).toEqual(BASELINE);
  });

  it('rejects a missing, zero or fractional value', () => {
    expect(() => parseBaseline('{}')).toThrow('clientLargestChunkBytes');
    expect(() => parseBaseline(JSON.stringify({ ...BASELINE, workerBytes: 0 }))).toThrow(
      'workerBytes',
    );
    expect(() => parseBaseline(JSON.stringify({ ...BASELINE, workerGzipBytes: 1.5 }))).toThrow(
      'workerGzipBytes',
    );
    expect(() => parseBaseline('[]')).toThrow('positive integer');
  });
});
