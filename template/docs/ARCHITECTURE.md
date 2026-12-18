# {{PRODUCT_NAME}} Architecture

{{PRODUCT_PITCH}}

This file covers how the frontend code is laid out. The backend API has its own repository and its own architecture notes.

## Premise

- The app is the frontend of a separate API with its own cookie auth.
- No Server Actions. Writes go through the API client.
- Public pages are static first.
- Cache Components is off (`cacheComponents: false` in `next.config.ts`).
- Every API path lives in `src/constants/apiRoutes.ts`.

## Layout

```
app/                       App Router: layouts, pages, route handlers
src/
  features/<name>/         one folder per feature
  features/global-ui/      shared UI primitives
  lib/                     cross-feature helpers and hooks, including apiClient.ts and env.ts
  constants/               shared constants, including apiRoutes.ts and routes.ts
  providers/               React providers and their hooks
  types/                   types shared across features
tests/                     shared test setup
e2e/                       Playwright tests
scripts/                   TypeScript build and deploy scripts
docs/                      this folder
.ai/rules/                 the rules
```

## A feature folder

```
src/features/<name>/
  <FeatureName>.tsx        the entry component
  components/
  hooks/
  services/                *.service.ts files, the only importers of apiClient
  store/
  types/                   *.types.ts for API types, *.enums.ts for enums
  utils/                   including <form>Schema.ts, one form's schema
  constants/
  tests/
  stories/
```

A feature imports another feature only through a pair on the allowed list. The list starts empty (STRUCT-014).

## From page to API

```
app/<route>/page.tsx
  -> src/features/<name>/<FeatureName>.tsx    the feature entry
  -> src/features/<name>/services/*.service.ts
  -> src/lib/apiClient.ts
  -> src/constants/apiRoutes.ts               the path
```

A page stays thin and renders the feature entry. A service owns one API call and its error mapping. Only a service imports `apiClient` (DATA-039). Only `apiRoutes.ts` spells out an `/api/` path (DATA-044).

## The sample route

`/health` is the template's one sample route. It renders `src/features/health/Health.tsx` with the report read from the API. `app/page.tsx` redirects `/` to it. A product replaces the redirect with its home page and keeps or removes the sample feature.

## Per-request pages

A page that exports `dynamic = 'force-dynamic'` is listed here with its reason, and carries the same reason in a comment in its file (DATA-006, DATA-007). The guard test ships no row for this list, so a reviewer reads it here.

| Page                  | Reason                   |
| --------------------- | ------------------------ |
| `app/health/page.tsx` | shows live backend state |

## Gates

The checks every change must pass are listed in `.factory/recipe.yml`. `.github/workflows/` runs the same checks on pull requests to `main`.
