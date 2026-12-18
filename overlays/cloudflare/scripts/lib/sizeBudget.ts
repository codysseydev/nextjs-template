// The decision part of the size budget (CF-008, CF-024). It reads no file and runs no command, so a test covers it.

// CF-024: the Worker gzip size stays under 8 MiB, below the 10 MiB limit of the Workers Paid plan.
export const WORKER_GZIP_LIMIT_BYTES = 8 * 1024 * 1024;

// CF-008, CF-024: a value may grow this far over its baseline before the check fails.
const GROWTH_LIMIT = 0.05;

export interface SizeMeasurement {
  /** Raw bytes of the largest `.js` file under `.next/static/chunks` (CF-008). */
  readonly clientLargestChunkBytes: number;
  /** Raw bytes of the Worker bundle wrangler uploads, source maps left out. */
  readonly workerBytes: number;
  /** Gzip bytes of the same bundle, at zlib's default level, the number `wrangler deploy` prints (CF-024). */
  readonly workerGzipBytes: number;
}

export interface BudgetResult {
  readonly failures: readonly string[];
  readonly report: readonly string[];
}

const MEASUREMENT_KEYS = ['clientLargestChunkBytes', 'workerBytes', 'workerGzipBytes'] as const;

export function parseBaseline(text: string): SizeMeasurement {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('The size baseline is not a JSON object.');
  }
  const record = parsed as Record<string, unknown>;
  const read = (key: (typeof MEASUREMENT_KEYS)[number]): number => {
    const value = record[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
      throw new Error(`The size baseline needs a positive integer "${key}".`);
    }
    return value;
  };
  return {
    clientLargestChunkBytes: read('clientLargestChunkBytes'),
    workerBytes: read('workerBytes'),
    workerGzipBytes: read('workerGzipBytes'),
  };
}

export function formatBaseline(measured: SizeMeasurement): string {
  return `${JSON.stringify(measured, null, 2)}\n`;
}

const kib = (bytes: number): string => `${(bytes / 1024).toFixed(2)} KiB`;

function growth(measured: number, baseline: number): string {
  const percent = ((measured - baseline) / baseline) * 100;
  return `${percent >= 0 ? '+' : ''}${percent.toFixed(2)}%`;
}

function line(label: string, measured: number, baseline: number, limit: string): string {
  return `${label}: ${kib(measured)} (baseline ${kib(baseline)}, ${growth(measured, baseline)}, ${limit})`;
}

/** Compares a build with the committed baseline. A missing baseline is a failure, never a pass (CF-008). */
export function checkBudget(
  measured: SizeMeasurement,
  baseline: SizeMeasurement | null,
): BudgetResult {
  if (baseline === null) {
    return {
      failures: [
        'scripts/size-budget.baseline.json is missing. Run `pnpm size-budget --update` after a build and commit the file.',
      ],
      report: [],
    };
  }
  const failures: string[] = [];
  const clientLimit = Math.floor(baseline.clientLargestChunkBytes * (1 + GROWTH_LIMIT));
  const workerLimit = Math.floor(baseline.workerGzipBytes * (1 + GROWTH_LIMIT));

  if (measured.clientLargestChunkBytes > clientLimit) {
    failures.push(
      `CF-008: the largest client chunk grew more than ${GROWTH_LIMIT * 100}% over the baseline.`,
    );
  }
  if (measured.workerGzipBytes > workerLimit) {
    failures.push(
      `CF-024: the Worker gzip size grew more than ${GROWTH_LIMIT * 100}% over the baseline.`,
    );
  }
  if (measured.workerGzipBytes > WORKER_GZIP_LIMIT_BYTES) {
    failures.push(
      `CF-024: the Worker gzip size is over the ${kib(WORKER_GZIP_LIMIT_BYTES)} budget.`,
    );
  }

  return {
    failures,
    report: [
      line(
        'Largest client chunk',
        measured.clientLargestChunkBytes,
        baseline.clientLargestChunkBytes,
        `limit ${kib(clientLimit)}`,
      ),
      line(
        'Worker gzip',
        measured.workerGzipBytes,
        baseline.workerGzipBytes,
        `limit ${kib(Math.min(workerLimit, WORKER_GZIP_LIMIT_BYTES))}`,
      ),
      line('Worker raw (not enforced)', measured.workerBytes, baseline.workerBytes, 'no limit'),
    ],
  };
}
