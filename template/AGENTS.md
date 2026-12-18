# {{PRODUCT_NAME}} agent guide

{{PRODUCT_PITCH}}

Next.js App Router frontend of a separate API with its own cookie auth. No Server Actions, static-first pages, Cache Components off. The full guide is `CLAUDE.md`; the layout is in `docs/ARCHITECTURE.md`.

- Product brain: decisions, glossary, brief and event model live in the `{{PRODUCT_SLUG}}-docs` brain vault. Read it before planning.

## Rules

The rules live in `.ai/rules/` (`.claude/rules` links there). Start with `index.md` and `core.md`. Every change reads the rule files whose `paths:` front matter matches the files it touches. A rule file with no match for your change is not loaded.

Add-on files load only when their package or script is present:

| File                                       | Loads when                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `.ai/rules/add-ons/untrusted-content.md`   | `react-markdown`, `rehype-sanitize`, `dompurify`, `isomorphic-dompurify` or `sanitize-html` is in `package.json` |
| `.ai/rules/add-ons/syntax-highlighting.md` | `react-syntax-highlighter` is in `package.json`                                                                  |
| `.ai/rules/add-ons/sentry.md`              | `@sentry/nextjs` is in `package.json`                                                                            |
| `.ai/rules/add-ons/turnstile.md`           | a file under `src/` or `app/` loads `challenges.cloudflare.com/turnstile`                                        |
| `.ai/rules/add-ons/radix.md`               | a `@radix-ui/*` package is in `package.json`                                                                     |
| `.ai/rules/add-ons/heroicons.md`           | `@heroicons/react` is in `package.json`                                                                          |
| `.ai/rules/add-ons/plausible.md`           | a file under `src/` or `app/` loads `plausible.io/js`                                                            |
| `.ai/rules/add-ons/axios.md`               | `axios` is in `package.json`                                                                                     |
| `.ai/rules/add-ons/cmdk.md`                | `cmdk` is in `package.json`                                                                                      |
| `.ai/rules/add-ons/mutation-testing.md`    | `@stryker-mutator/core` is in `package.json`                                                                     |

The overlay `.ai/rules/overlays/cloudflare.md` loads because `@opennextjs/cloudflare` is a dependency and `wrangler.jsonc` exists.

## Precedence

Pack rules win over vendored skills (`skills-lock.json`). Known clashes: DATA-019 (lazy loading), DATA-070 (no Server Actions), DATA-065 (no `loading.tsx`), DATA-067 (no hand memoization), UI-053 (above-the-fold images). Follow the pack rule and say so.

## Commands

`.factory/recipe.yml` is the gate source. Run `pnpm install`, then `pnpm typecheck`, `pnpm check`, `pnpm knip`, `pnpm test`, `pnpm build`, the `cf-size` step (`pnpm exec opennextjs-cloudflare build && pnpm size-budget`, the Worker build and the size budget), `pnpm e2e`.

Never use em dashes in code comments, docs or commit messages.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
