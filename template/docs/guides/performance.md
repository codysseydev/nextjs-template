# Performance

The record of client sizes for {{PRODUCT_NAME}} (CF-008). The size budget guards the Worker and the largest client chunk. This file records the per-route first-load sizes the budget does not cover.

## Per-route first-load size

Sizes are bytes of the JavaScript and CSS a browser loads for the first view of a route, measured on a production build of the template with `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`. Gzip is `gzip` at its default level, the size on the wire.

| Route     | Kind                      | JS raw  | JS gzip | CSS raw | CSS gzip | Notes                                                           |
| --------- | ------------------------- | ------- | ------- | ------- | -------- | --------------------------------------------------------------- |
| shared    | chunks every page loads   | 518,871 | 155,669 | 17,085  | 4,221    | 9 JS files and 1 CSS file, from the layout                      |
| `/`       | redirect                  | 0       | 0       | 0       | 0        | answers 307 to `/health`, loads no script                       |
| `/health` | dynamic (`force-dynamic`) | 641,521 | 193,291 | 17,085  | 4,221    | the shared chunks plus 1 route chunk (122,650 raw, 37,622 gzip) |

- `/health` also sends an HTML document of 8,580 bytes (2,558 gzip), rendered per request.
- Left out: the `noModule` polyfill chunk (112,594 raw, 39,473 gzip), which browsers that support modules do not load.
- The largest single client chunk is 234,742 bytes raw. That is the number in `scripts/size-budget.baseline.json`.

## Worker size baseline

From `scripts/size-budget.baseline.json`, measured with `opennextjs-cloudflare build` and `wrangler deploy --dry-run`:

| Measurement                       | Bytes     |
| --------------------------------- | --------- |
| Largest client chunk (raw)        | 234,742   |
| Worker bundle (raw, not enforced) | 4,962,726 |
| Worker bundle (gzip)              | 1,048,068 |

## What guards these numbers

`pnpm size-budget` (`scripts/size-budget.ts`) runs after `opennextjs-cloudflare build`. It fails when the largest client chunk or the Worker gzip size grows more than 5% over the baseline, when the Worker gzip size passes 8 MiB, or when the baseline file is missing. The raw Worker size is reported and not enforced. The deploy script runs the same check.

The check does not look at per-route sizes. Regenerate the table above at each release, and with each Next or large dependency upgrade. A pull request that adds a dependency to server code, or claims a client size saving, states the size before and after in its description.

## How to regenerate the table

`next build` in this version of Next.js (Turbopack) does not print a size per route, so the table comes from the build output:

1. `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000 pnpm build`
2. Start the app with `pnpm exec next start` and a stand-in API on the same address, so `/health` renders.
3. Request each route without following redirects, and collect every `/_next/static/**/*.js` and `.css` path in the response.
4. Add up the size of those files in `.next/static`, raw and gzipped. Chunks that every route lists are the shared row, and the rest is the route's own.
