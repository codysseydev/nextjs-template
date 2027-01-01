# nextjs-template

A template for the Next.js frontend of a product that has its own API. `template/` is a tokenized app, `scripts/new-repo.py` fills in a product name, a slug and feature folders, and `overlays/cloudflare/` adds the Cloudflare Workers deploy.

## The app

- The frontend of a separate API. The API owns the data and the cookie auth session; the browser sends the cookie, the app never stores a token.
- No Server Actions. Every write goes through one API client, and only a feature's `*.service.ts` imports it.
- Static first: public pages prerender. A page that must read per request says why in a comment and in `docs/ARCHITECTURE.md`.
- Cache Components is off (`cacheComponents: false`).
- One sample route, `/health`, shows the API's health report. `/` redirects to it.

## Stack

Versions are in `template/package.json` and `template/pnpm-workspace.yaml`; nothing is pinned twice here.

| Area          | Choice                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------- |
| Framework     | Next.js (App Router), React with the React Compiler                                         |
| Language      | TypeScript, run directly by Node for `scripts/` (erasable syntax only)                      |
| Runtime       | Node 26, pnpm 11                                                                            |
| Data          | TanStack Query, `@xstate/store` with `@xstate/store-react`                                  |
| Forms         | React Hook Form, `@hookform/resolvers`, Zod                                                 |
| Styling       | Tailwind CSS 4 (`@tailwindcss/postcss`), `tailwind-merge`                                   |
| Toolchain     | Vite+ (`vite-plus`, from the pnpm catalog): Oxfmt, Oxlint with type checks, Vitest          |
| Tests         | Vitest, Testing Library, jsdom, Playwright (API checks against a stub API)                  |
| Dead code     | Knip                                                                                        |
| Components    | Storybook with the Vite builder                                                             |
| Host          | Cloudflare Workers through `@opennextjs/cloudflare`, with `wrangler`                        |

## Make a product repository

```
python3 scripts/new-repo.py --name "Sample Product" --slug sample-product \
    --pitch "One line." --target ../sample-product --modules Orders,SessionPacks
```

The target has to be missing or empty. The script copies `template/`, then the Cloudflare overlay, then one scaffold per module, replacing the tokens. It stops with exit code 2 on bad input or when a `{{TOKEN}}` is left, and otherwise runs `git init -b main` and makes the first commit.

| Flag        | Meaning                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `--name`    | Product name. No double quote, apostrophe, backslash, dollar sign, ampersand, less-than or greater-than sign, or newline.            |
| `--slug`    | Lowercase letters, digits and single hyphens, no trailing hyphen. Names the Worker, the R2 bucket and the package.                   |
| `--pitch`   | One line.                                                                                                                            |
| `--target`  | Directory to create.                                                                                                                 |
| `--modules` | Comma-separated feature names, StudlyCase (`SessionPacks`) or kebab-case (`session-packs`). Each becomes `src/features/<kebab>/`.    |
| `--date`    | `YYYY-MM-DD`, default today. Written into the product README.                                                                        |
| `--no-git`  | Skip `git init` and the first commit.                                                                                                |

`--modules` refuses `health` (already in the template) and the names reserved for shared code: `global-ui`, `lib`, `constants`, `providers`, `types`, `app`, `api`, `cached`, `tests`.

Tokens: `{{PRODUCT_NAME}}`, `{{PRODUCT_SLUG}}`, `{{PRODUCT_PITCH}}` and `{{DATE}}` in `template/`; `module-template/` also uses `{{MODULE}}` and `{{MODULE_PASCAL}}`. File and folder names may carry tokens. JSON files get JSON-escaped values. A product name or pitch reaches TypeScript only through `template/src/constants/product.json`, never as a token in a `.ts` or `.tsx` file.

## Cloudflare overlay

`overlays/cloudflare/` holds the files that tie a product to Cloudflare Workers: `wrangler.jsonc`, `open-next.config.ts`, `public/_headers`, the deploy script and the size budget with its baseline. `new-repo.py` copies it over the product at the same paths. Its `README.md` and `overlay.json` stay here. The overlay README lists the choices that differ from a bare OpenNext setup and what a product still does by hand (the Worker, the R2 bucket, HSTS in the zone settings).

To target another host, replace the folder and point `DEFAULT_OVERLAY` in `scripts/new-repo.py` at it.

## Rule copies

`template/.ai/rules/` holds byte-for-byte copies of the Next.js Kanon rule files from `codysseydev/codyssey-skills` (`kanon/nextjs-kanon/references/`, plus `core.md` from `kanon/core-kanon/references/`). `scripts/rules-manifest.json` pins one commit of that repository and lists every copy with its source path and sha256. A product reads the rules through `.claude/rules`, a symlink to `.ai/rules`.

```
python3 scripts/sync-rules.py                    # write every copy from the pinned commit
python3 scripts/sync-rules.py --check            # offline: copies match the manifest, no extra files
python3 scripts/sync-rules.py --update           # move the pin to the newest main, rewrite copies and manifest
python3 scripts/sync-rules.py --update --ref REV # move the pin to REV
```

The source is `--skills <dir>`, then the `KANON_SKILLS_DIR` environment variable (a git checkout of the source repository), then a shallow fetch into `.cache/`. Never edit a copy by hand: change the source and run `--update`. The script lives at this repository's root and not in `template/scripts/`, because the `scripts/` folder of a product holds TypeScript and its JSON data files only.

## The guard test

`template/src/lib/tests/architectureRules.test.ts` reads the files of a product (`app/`, `src/`, `tests/` and `next.config.ts`) and checks rules a linter does not cover, one row per rule id (layout, imports, API paths, the Content-Security-Policy, the Cloudflare header rule and others). The rows are in `guardRows.ts`. Each row ships an empty allowlist, a one-sentence fix, a violating fixture and a clean fixture, and the meta-tests prove the row fires on the first and stays quiet on the second. It runs as part of `pnpm test`.

## Tests

```
python3 -m unittest discover -s tests
KANON_SKILLS_DIR=/path/to/codyssey-skills python3 -m unittest tests.test_rules_drift -v
```

| File                    | Covers                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `test_new_repo.py`      | The generator: tokens, flags, refusals, modules, git, the file tree of a generated product.                                  |
| `test_overlay.py`       | The Cloudflare overlay: Worker config, headers, file list, `package.json` keys, size budget limits.                          |
| `test_rules_drift.py`   | The rule copies against the manifest and index, and, with `KANON_SKILLS_DIR` set, against the source at the pinned commit.   |
| `test_gates.py`         | The recipe parser always, and the gate run below only with `NEXTJS_TEMPLATE_GATES=1`.                                        |

Python standard library only; nothing to install.

## Recipe and proof

`.factory/recipe.yml` is the gate source of this repository, in the shape the factory reads:

| Step    | Command                                                         |
| ------- | --------------------------------------------------------------- |
| `unit`  | `python3 -m unittest discover -s tests` (the gate run is skipped) |
| `drift` | `python3 scripts/sync-rules.py --check` (offline)               |
| `gates` | `NEXTJS_TEMPLATE_GATES=1 python3 -m unittest tests.test_gates -v` |

The gate run generates `Sample Product` with `--modules Orders,SessionPacks` into a temp directory, runs `git init` there, and runs every step of the generated product's own `.factory/recipe.yml` in order: `pnpm install --frozen-lockfile`, `typecheck`, `check`, `knip`, `test`, `build`, `cf-size` (the OpenNext build and the size budget) and `e2e`. It strips `NEXT_PUBLIC_API_BASE_URL` from the environment first, so a step that needs it has to set it. It then installs again with `--frozen-lockfile` and fails if `pnpm-lock.yaml` changed, which proves the committed lockfile still matches the generated `package.json`. It needs network and several minutes, and removes its temp directory when done.

The product's gates are also listed in its `.github/workflows/`, written for GitHub Actions but not run by the factory.

To prove the root recipe from a clean clone, commit it and run `prove-recipe.py` from the factory-onboard skill.

## Refresh `pnpm-lock.yaml`

`template/pnpm-lock.yaml` is committed and holds no token. After changing `template/package.json`, generate a product with `--no-git`, run `git init` and `pnpm install` there (never inside `template/`: `prepare` runs `vp config`, which writes hook settings into the nearest git config), and copy the lockfile back.

## License

This repository is under the MIT license, see `LICENSE`. The rule copies in `template/.ai/rules/` come from codyssey-skills, which has the same license and copyright holder. A repository made with `new-repo.py` gets no `LICENSE` file. Its owner chooses the license.
