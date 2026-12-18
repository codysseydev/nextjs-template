# Cloudflare overlay

Deploys the template app to Cloudflare Workers through OpenNext. `scripts/new-repo.py` copies this folder on top of `template/`, so a path here is the path in the product. Tokens (`sample-product`) are replaced on copy.

## What it adds to a product

This README and `overlay.json` stay in this repository. `scripts/new-repo.py` copies neither, so the product keeps the README of the template.

| File                                | Purpose                                                                                                                                  |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `wrangler.jsonc`                    | Worker name, `.open-next` entry and assets, `nodejs_compat` and `global_fetch_strictly_public`, edge cache, self binding, R2 cache bucket |
| `open-next.config.ts`               | OpenNext config: the R2 incremental cache and the memory queue                                                                           |
| `public/_headers`                   | One-year immutable cache headers for `public/assets/` (CF-018) and `/_next/static/*` (CF-007), see below                                |
| `scripts/size-budget.ts`            | The size budget check (CF-008, CF-024), run after a build with `pnpm size-budget`                                                        |
| `scripts/lib/sizeBudget.ts`         | The comparison the check makes, kept apart so a test covers it                                                                           |
| `scripts/lib/tests/sizeBudget.test.ts` | The test of that comparison                                                                                                           |
| `scripts/size-budget.baseline.json` | The committed baseline the check compares with                                                                                           |
| `scripts/deploy-cloudflare.ts`      | The deploy script (CF-023): build, size budget, then the OpenNext deploy                                                                 |

`overlay.json` lists these files and the `package.json` keys the overlay owns.

## Choices that differ from a bare OpenNext setup

- **R2 incremental cache.** `open-next.config.ts` uses `r2IncrementalCache`, and `wrangler.jsonc` binds the bucket as `NEXT_INC_CACHE_R2_BUCKET` (the name OpenNext reads) to `{{PRODUCT_SLUG}}-frontend-cache`. The bucket has to exist before the first deploy. `opennextjs-cloudflare build` and `wrangler deploy --dry-run` do not need it.
- **No HSTS in the app.** `next.config.ts` sets no `Strict-Transport-Security` header (CF-019). The product turns HSTS on in the Cloudflare zone settings.
- **`/_next/static` has its immutable header in two places (CF-007), and both stay.** `public/_headers` carries `/_next/static/*`, and `next.config.ts` carries `/_next/static/:path*` in production only. Cloudflare serves a static asset without running the Worker, so only `_headers` reaches a chunk there. Measured with `opennextjs-cloudflare preview` and `curl -I` on a chunk: without the `_headers` rule the response is `Cache-Control: public, max-age=0, must-revalidate`, and with it `public, max-age=31536000, immutable`. The `next.config.ts` entry covers `next start` and every host that runs the app itself, and it is absent in development, where a chunk keeps its URL while its content changes.
- **The size budget enforces two numbers and records a third.** The largest client chunk and the Worker gzip size fail the check when they grow more than 5% over the baseline, and the gzip size also fails over 8 MiB. The raw Worker size stays in the baseline and in the report as "not enforced": the rules set no threshold for it.
- **The deploy script ends in `opennextjs-cloudflare deploy`, not a bare `wrangler deploy`.** OpenNext fills the R2 cache first, then runs `wrangler deploy` itself.
- **Skew protection is off, so the skew mapping is not applicable (CF-017, CF-023).** `open-next.config.ts` has no `skewProtection` block and the repository has no `scripts/lib/skewMapping.ts`. A product that turns skew protection on adds the mapping builder, makes the deploy script stop when it cannot build the mapping, and adds the sync test that compares the mapping limits with the OpenNext config.

## What lives in the template instead

A `package.json` in this folder would replace the template's whole file, so the Cloudflare entries stay in `template/package.json`:

- scripts `preview`, `deploy`, `cf-typegen` and `size-budget`
- dependencies `@opennextjs/cloudflare` and `wrangler`

Run the deploy script as `pnpm run deploy`: `pnpm deploy` is a built-in pnpm command.

## What a product still does

- Create the Worker in the Cloudflare dashboard (or let the first `pnpm run deploy` create it), then add routes or a custom domain there. The overlay holds no account id, route or secret.
- Create the R2 bucket, and turn on HSTS in the Cloudflare zone settings before real traffic (the product README says how).
- Refresh `scripts/size-budget.baseline.json` with `pnpm size-budget --update` in a pull request that adds an intended increase, and regenerate the per-route first-load sizes in `docs/guides/performance.md` (CF-008) at each release and with each Next or large dependency upgrade.
- Turn on skew protection when the product needs it (CF-017, CF-023).

## Replace it with another host

1. Delete this folder and add `overlays/<host>/` with the same layout: files at their product paths, plus an `overlay.json` listing them.
2. Point `DEFAULT_OVERLAY` in `scripts/new-repo.py` at the new folder.
3. Move the host scripts and dependencies named in `overlay.json` out of `template/package.json`, and remove `.ai/rules/overlays/cloudflare.md` with its row in `.ai/rules/index.md`.

`tests/test_overlay.py` checks this overlay and has to be replaced with the new host's check.
