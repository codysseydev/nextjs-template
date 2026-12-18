# {{PRODUCT_NAME}}

{{PRODUCT_PITCH}}

The frontend of a separate API, built with the Next.js App Router. The API owns the data and the cookie auth session. This repo owns the pages, the UI and the calls to the API. See `docs/ARCHITECTURE.md`.

## Product brain

The product's decisions, glossary, brief and event model live in the `{{PRODUCT_SLUG}}-docs` brain vault. Read it before planning any change, and record new decisions there. This repo holds code and repo-local docs only.

## Premise

- Cookie auth, owned by the API. The API sets the session cookie and the browser sends it.
- No Server Actions. Every write goes through the one API client.
- Public pages are static first.
- Cache Components is off (`cacheComponents: false` in `next.config.ts`).
- Every API path lives in `src/constants/apiRoutes.ts`.

## Standards live in .ai/rules/

Every coding standard is a rule file in `.ai/rules/`, scoped by a `paths:` front matter and loaded when a matching file is read (`.claude/rules` links there). `AGENTS.md` lists the add-on files and the Cloudflare overlay with the condition that loads each. Start with `.ai/rules/index.md` and `core.md`. Do not restate rules elsewhere; edit the rule file.

Upstream skills are pinned in `skills-lock.json` and installed, never copied. Where a pack rule and a vendored skill disagree, the pack rule wins (`AGENTS.md` names the known clashes).

## Documentation (`/docs`)

- `ARCHITECTURE.md`: premise, folder map, the page to API flow
- `decisions/`: repo-local ADRs
- `guides/performance.md`: per-route first-load sizes and the size baselines (CF-008)
- `reference/global-ui-components.md`: the shared UI catalog
- `architecture/third-party-origins.md`: the record of external script origins

## Commands

```bash
pnpm install     # also installs the git hooks (vp config)
pnpm typecheck   # next typegen, then tsc for the app and for scripts/
pnpm check       # vp check: Oxfmt, then Oxlint with type checks
pnpm knip        # unused files, exports and packages
pnpm test        # vp test run: Vitest and Testing Library
pnpm build       # next build
pnpm exec opennextjs-cloudflare build && pnpm size-budget   # the Worker build and the size budget (CF-008, CF-024)
pnpm e2e         # Playwright
```

`.factory/recipe.yml` is the gate source: the checks every change must pass are listed there. This list mirrors it. If the two differ, the recipe wins.

## Workflow

Branches start from `main` and PRs target `main`. Run the gates before pushing.

After the gates pass, update whatever the change made stale: the matching file in `docs/`, a rule in `.ai/rules/`, the component catalog. A change that settles an architectural question gets an ADR (`docs/decisions/README.md`).

## Writing

No em dashes. Short, direct sentences; name the file, the command, the number. No filler transitions, no hedging.
