# {{PRODUCT_NAME}} frontend

{{PRODUCT_PITCH}}

This is the Next.js frontend of {{PRODUCT_NAME}}. The backend API owns the data and the cookie auth session. This repo holds the pages, the UI and the calls to the API.

## Requirements

- Node 26. `.nvmrc` holds the major, and `package.json` fails the install on another one.
- pnpm 11. `packageManager` in `package.json` names the exact version.

## Setup

```bash
cp .env.example .env     # then set the API URL and the site URL
pnpm install
pnpm dev                 # http://localhost:3000
```

`.env.example` lists every variable. Add a new variable there, never to a committed `.env`.

## Checks

```bash
pnpm typecheck   # next typegen and wrangler types, then tsc for the app and for scripts/
pnpm check       # vp check: Oxfmt, then Oxlint with type checks
pnpm knip        # unused files, exports and packages
pnpm test        # Vitest and Testing Library
pnpm build       # next build
pnpm size-budget # after opennextjs-cloudflare build: client chunk and Worker size against the baseline
pnpm e2e         # Playwright, against a stand-in API
```

`.factory/recipe.yml` lists the checks every change must pass. `.github/workflows/` runs the same checks on pull requests to `main`.

## Where things live

- Rules: `.ai/rules/`. Start with `index.md` and `core.md`. `AGENTS.md` says which files load when.
- Layout and the page to API flow: `docs/ARCHITECTURE.md`.
- API paths: every path is a constant in `src/constants/apiRoutes.ts`, and nothing else spells out an `/api/` URL.
- Decisions: `docs/decisions/`.
- Client sizes per route and the size baselines: `docs/guides/performance.md` (CF-008).
- Pinned upstream skills: `skills-lock.json`, installed with `npx skills install`.

## Health sample page

The sample health page shows the API's `/api/health/status` report. It is the template's proof that the frontend reaches the backend, and `pnpm e2e` checks the same endpoint against a stand-in API.

## Deploy

The app deploys to Cloudflare Workers through OpenNext. The Worker config is `wrangler.jsonc`, and the rules for it are in `.ai/rules/overlays/cloudflare.md`.

Before the first deploy:

1. Create the R2 bucket of the incremental cache. `wrangler.jsonc` binds it as `NEXT_INC_CACHE_R2_BUCKET` and names it `{{PRODUCT_SLUG}}-frontend-cache`:

   ```bash
   pnpm exec wrangler r2 bucket create {{PRODUCT_SLUG}}-frontend-cache
   ```

   The deploy also tries to create a missing bucket, and that works only when the API token may manage R2.

2. Turn on HSTS in the Cloudflare zone settings (SSL/TLS, Edge Certificates, HTTP Strict Transport Security) before real traffic arrives. The app sends no `Strict-Transport-Security` header (CF-019), so until the zone setting is on, browsers are never told to stay on https.
3. Set `NEXT_PUBLIC_API_BASE_URL` in the build environment. A build or a `next start` without it fails with a named error.

Deploy with `pnpm run deploy` (`pnpm deploy` is a built-in pnpm command). The script builds, runs the size budget and then runs the OpenNext deploy, which fills the R2 cache before it uploads the Worker.

`pnpm size-budget` compares the largest client chunk and the Worker gzip size with `scripts/size-budget.baseline.json` after a build. It fails when either grows more than 5% over the baseline, when the Worker gzip size passes 8 MiB, or when the baseline is missing. An intended increase runs `pnpm size-budget --update` and commits the new baseline in the same pull request.

Generated on {{DATE}}.
