import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { checkBudget, formatBaseline, parseBaseline } from './lib/sizeBudget.ts';
import type { SizeMeasurement } from './lib/sizeBudget.ts';

// CF-008 and CF-024. Run it after `opennextjs-cloudflare build`: `pnpm size-budget`.
// `pnpm size-budget --update` rewrites the baseline from the current build, for an intended increase.
// Erasable TypeScript only: Node runs this file directly (TOOLING-007).

const BASELINE_PATH = 'scripts/size-budget.baseline.json';
const CLIENT_CHUNKS_DIR = '.next/static/chunks';
const OPEN_NEXT_WORKER = '.open-next/worker.js';

function listFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

function measureClientLargestChunk(): number {
  if (!existsSync(CLIENT_CHUNKS_DIR)) {
    throw new Error(`${CLIENT_CHUNKS_DIR} is missing. Run \`opennextjs-cloudflare build\` first.`);
  }
  const sizes = listFiles(CLIENT_CHUNKS_DIR)
    .filter((path) => path.endsWith('.js'))
    .map((path) => statSync(path).size);
  const largest = Math.max(0, ...sizes);
  if (largest === 0) throw new Error(`${CLIENT_CHUNKS_DIR} holds no .js chunk.`);
  return largest;
}

// The Worker size is the bundle wrangler uploads, not `.open-next/worker.js`: wrangler bundles the OpenNext output.
// `--dry-run --outdir` writes that bundle without uploading anything and needs no Cloudflare login.
function measureWorker(): Pick<SizeMeasurement, 'workerBytes' | 'workerGzipBytes'> {
  if (!existsSync(OPEN_NEXT_WORKER)) {
    throw new Error(`${OPEN_NEXT_WORKER} is missing. Run \`opennextjs-cloudflare build\` first.`);
  }
  const outdir = mkdtempSync(join(tmpdir(), 'size-budget-'));
  try {
    const result = spawnSync(
      'pnpm',
      ['exec', 'wrangler', 'deploy', '--dry-run', '--outdir', outdir],
      {
        stdio: ['ignore', 'ignore', 'inherit'],
        // OPEN_NEXT_DEPLOY stops wrangler from handing the deploy back to OpenNext. CI keeps it from prompting.
        env: { ...process.env, OPEN_NEXT_DEPLOY: 'true', CI: '1', WRANGLER_HIDE_BANNER: 'true' },
      },
    );
    if (result.status !== 0)
      throw new Error('`wrangler deploy --dry-run` failed, so the Worker size is unknown.');
    const bundle = listFiles(outdir)
      .filter((path) => !path.endsWith('.map') && !path.endsWith('README.md'))
      .map((path) => readFileSync(path));
    return {
      workerBytes: bundle.reduce((total, file) => total + file.length, 0),
      workerGzipBytes: bundle.reduce((total, file) => total + gzipSync(file).length, 0),
    };
  } finally {
    rmSync(outdir, { recursive: true, force: true });
  }
}

function main(): number {
  const measured: SizeMeasurement = {
    clientLargestChunkBytes: measureClientLargestChunk(),
    ...measureWorker(),
  };

  if (process.argv.includes('--update')) {
    writeFileSync(BASELINE_PATH, formatBaseline(measured));
    console.log(`Wrote ${BASELINE_PATH}. Commit it in the pull request that adds the increase.`);
    return 0;
  }

  const baseline = existsSync(BASELINE_PATH)
    ? parseBaseline(readFileSync(BASELINE_PATH, 'utf8'))
    : null;
  const { failures, report } = checkBudget(measured, baseline);
  for (const row of report) console.log(row);
  for (const failure of failures) console.error(failure);
  return failures.length === 0 ? 0 : 1;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
