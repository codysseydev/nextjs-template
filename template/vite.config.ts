import { defineConfig } from 'vite-plus';

export default defineConfig({
  // Each file extension matches one key, so Oxfmt (`vp fmt`) always runs before Oxlint (`vp lint`).
  staged: {
    '*.{ts,tsx,js,jsx,mjs,cjs}': ['vp fmt', 'vp lint --fix --deny-warnings'],
    '*.{json,css,md,yml,yaml}': 'vp fmt',
  },
  fmt: {
    singleQuote: true,
    ignorePatterns: [
      '.ai/**',
      '.claude/**',
      'pnpm-lock.yaml',
      '.next/**',
      '.open-next/**',
      'storybook-static/**',
      'coverage/**',
      'cloudflare-env.d.ts',
    ],
  },
  lint: {
    ignorePatterns: [
      '.next/**',
      '.open-next/**',
      'storybook-static/**',
      'coverage/**',
      'playwright-report/**',
      'next-env.d.ts',
      'cloudflare-env.d.ts',
    ],
    // `plugins` replaces Oxlint's default list, so the built-in ones are written out in full.
    plugins: ['nextjs', 'oxc', 'typescript', 'unicorn', 'react', 'jsx-a11y'],
    jsPlugins: ['vite-plus/oxlint-plugin', '@tanstack/eslint-plugin-query'],
    options: {
      typeAware: true,
      typeCheck: true,
      reportUnusedDisableDirectives: 'error',
    },
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
      // TOOLING-010: a symbol used only as a type is imported with `import type`.
      'typescript/consistent-type-imports': 'error',
      // TOOLING-005: the six enforced rules of @tanstack/eslint-plugin-query. `no-void-query-fn` stays off (it needs type information).
      '@tanstack/query/exhaustive-deps': 'error',
      '@tanstack/query/no-rest-destructuring': 'error',
      '@tanstack/query/stable-query-client': 'error',
      '@tanstack/query/no-unstable-deps': 'error',
      '@tanstack/query/infinite-query-property-order': 'error',
      '@tanstack/query/mutation-property-order': 'error',
      'react/button-has-type': 'error',
      'react/jsx-key': 'error',
    },
    overrides: [
      {
        // TOOLING-011: one entry covers every ts and tsx file under app/, src/ (stories included) and scripts/.
        files: ['app/**/*.{ts,tsx}', 'src/**/*.{ts,tsx}', 'scripts/**/*.ts'],
        rules: {
          'typescript/no-unnecessary-condition': 'error',
        },
      },
    ],
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    // TYPES-030: mocks, stubbed globals and stubbed env reset before each test, so a test file does not.
    clearMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
    // A test sits in a `tests/` folder next to its code, including `src/lib/tests/` and `app/tests/` (TYPES-017, TYPES-018). The root `tests/` holds the shared setup file.
    include: ['{src,app,tests}/**/*.test.{ts,tsx}', 'scripts/**/tests/**/*.test.ts'],
  },
  // Lets tests import through the `@/*` alias of tsconfig.json.
  resolve: { tsconfigPaths: true },
});
