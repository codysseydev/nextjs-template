import { spawnSync } from 'node:child_process';

// CF-023: every deploy goes through this script: `pnpm run deploy` (`pnpm deploy` is a built-in pnpm command).
// Build, size budget (CF-008, CF-024), then the OpenNext deploy. Extra arguments go to `opennextjs-cloudflare deploy`.
//
// The last step is `opennextjs-cloudflare deploy` and not a bare `wrangler deploy`. It fills the R2 incremental cache,
// builds the skew mapping when skew protection is on, and then runs `wrangler deploy` itself. A bare `wrangler deploy`
// would upload a Worker whose cache is empty.
//
// Skew protection is off in open-next.config.ts, so there is no skew mapping to build (CF-017, CF-023): both rules apply
// only when a product turns it on, and then `scripts/lib/skewMapping.ts` and its sync test arrive with that change.
// Erasable TypeScript only: Node runs this file directly (TOOLING-007).

function run(label: string, command: string, args: readonly string[]): void {
  console.log(`\n> ${label}`);
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`${label} failed.`);
    process.exit(result.status ?? 1);
  }
}

run('Build', 'pnpm', ['exec', 'opennextjs-cloudflare', 'build']);
run('Size budget', 'node', ['scripts/size-budget.ts']);
run('Deploy', 'pnpm', ['exec', 'opennextjs-cloudflare', 'deploy', ...process.argv.slice(2)]);
