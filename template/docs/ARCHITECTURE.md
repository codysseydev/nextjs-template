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

## When a call fails

The API answers a failure with JSON:

```json
{ "message": "...", "code": "order_locked", "errors": { "starts_at": ["..."] } }
```

`message` is always there, `code` is optional snake_case, and `errors` is Laravel's map of field to messages on a 422.

- `apiClient` throws an `ApiClientError` that keeps the status and these details (`src/lib/apiClientError.ts`).
- A service turns it into a `ServiceError` with `toServiceError`, passing a message for each code it knows. Any other code gets the message for the status, and a 429 always gets the wait message.
- A form calls `parseApiFormError` with a map from API field name to form field name.

```ts
// src/features/orders/constants/orderErrors.ts
export const ORDER_ERROR_MESSAGES = { order_locked: 'This order can no longer be changed.' };
```

```ts
// src/features/orders/services/order.service.ts
import { ORDER_ERROR_MESSAGES } from '../constants/orderErrors';

async function updateOrder(id: string, input: OrderInput): Promise<void> {
  try {
    await apiClient.put(API_ROUTES.orders.detail(id), { starts_at: input.startsAt });
  } catch (error) {
    throw toServiceError(error, ORDER_ERROR_MESSAGES);
  }
}

export const orderService = { updateOrder };
```

```ts
// in the form component
const onSubmit = async (values: OrderInput) => {
  try {
    await orderService.updateOrder(orderId, values);
  } catch (error) {
    const { message, fieldErrors } = parseApiFormError(error, { starts_at: 'startsAt' });
    setError('root', { type: 'server', message });
    for (const fieldError of fieldErrors) {
      setError(fieldError.field, { type: 'server', message: fieldError.message });
    }
  }
};
```

The API's `message` is never shown. Its field messages from a 422 or a 409 are. List every field the form sends. An API field that is not in the map, a nested name such as `items.0.name` included, gets no field error, and the user sees only the form message. Where the app has a toast, it shows `message` there too (DATA-037). `getServiceErrorCode(error, ORDER_ERROR_MESSAGES)` returns the code of a caught error when a screen has to act on it.

## The sample route

`/health` is the template's one sample route. It renders `src/features/health/Health.tsx` with the report read from the API. `app/page.tsx` redirects `/` to it. A product replaces the redirect with its home page and keeps or removes the sample feature.

## Per-request pages

A page that exports `dynamic = 'force-dynamic'` is listed here with its reason, and carries the same reason in a comment in its file (DATA-006, DATA-007). The guard test ships no row for this list, so a reviewer reads it here.

| Page                  | Reason                   |
| --------------------- | ------------------------ |
| `app/health/page.tsx` | shows live backend state |

## Gates

The checks every change must pass are listed in `.factory/recipe.yml`. `.github/workflows/` runs the same checks on pull requests to `main`.
