import {
  findApiClientImports,
  findApiLiterals,
  findBareOutlineRemoval,
  findBoundaryBreaks,
  findEnvReads,
  findEveryFile,
  findHstsHeader,
  findLazyLoading,
  findMainLandmarks,
  findMissingServerOnly,
  findNextHeadersImports,
  findNonExhaustiveSwitches,
  findPattern,
  findRuntimeValuesInTypeFiles,
  findTimeoutOptions,
  findUnknownUtilities,
  findUnpinnedLocaleCalls,
  findResetWithoutKeepFieldsRef,
  findWatchInRender,
  findWeakCsp,
} from './guardChecks';
import type { FileMap, GuardRow } from './guardRunner';

const lines = (...rows: string[]): string => `${rows.join('\n')}\n`;

const SOURCE = ['app/**/*.{ts,tsx}', 'src/**/*.{ts,tsx}'];
const TESTS = ['**/tests/**', '**/*.test.{ts,tsx}'];
const STORIES = ['**/*.stories.{ts,tsx}', '**/stories/**'];
const TEST_FILES = [
  'src/**/tests/**/*.{ts,tsx}',
  'app/**/tests/**/*.{ts,tsx}',
  'tests/**/*.{ts,tsx}',
  '**/*.test.{ts,tsx}',
];

const CLEAN_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "connect-src 'self'",
  'upgrade-insecure-requests',
];

// The Content-Security-Policy part of a next.config.ts, written the way the template writes it.
function nextConfig(directives: readonly string[], headerKey = 'Content-Security-Policy'): string {
  const entries = directives.map((directive) => `  ${JSON.stringify(directive)},`).join('\n');
  return lines(
    "import type { NextConfig } from 'next';",
    '',
    "// The enforced policy never contains 'unsafe-eval'.",
    'const policy = [',
    entries,
    "].join('; ');",
    '',
    'const nextConfig: NextConfig = {',
    '  async headers() {',
    `    return [{ source: '/:path*', headers: [{ key: '${headerKey}', value: policy }] }];`,
    '  },',
    '};',
    '',
    'export default nextConfig;',
  );
}

const replaceDirective = (name: string, value: string | undefined): string[] =>
  CLEAN_CSP.flatMap((directive) => {
    if (!directive.startsWith(name)) return [directive];
    return value === undefined ? [] : [value];
  });

/** A small project that passes every row. A row fixture is an overlay on it. */
export const BASE_FILES: FileMap = {
  'app/layout.tsx': lines(
    "import type { ReactNode } from 'react';",
    "import './globals.css';",
    '',
    'export default function RootLayout({ children }: { children: ReactNode }) {',
    '  return (',
    '    <html lang="en">',
    '      <body className="bg-background text-foreground min-h-dvh">',
    '        <main>{children}</main>',
    '      </body>',
    '    </html>',
    '  );',
    '}',
  ),
  'app/page.tsx': lines(
    'export default function HomePage() {',
    '  return <h1 className="text-lead">Home</h1>;',
    '}',
  ),
  'app/globals.css': lines(
    "@import 'tailwindcss';",
    '',
    '@theme {',
    '  --color-background: #ffffff;',
    '  --color-foreground: #171717;',
    '  --text-lead: 1.25rem;',
    '}',
  ),
  'next.config.ts': nextConfig(CLEAN_CSP),
  'src/lib/env.ts': lines(
    'export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";',
  ),
  'src/lib/apiClient.ts': lines(
    'export async function apiClient(path: string): Promise<unknown> {',
    '  const response = await fetch(path);',
    '  return response.json();',
    '}',
  ),
  'src/lib/formatDate.ts': lines(
    'export function formatPublishDate(date: Date): string {',
    "  return date.toLocaleDateString('en-GB', { timeZone: 'UTC' });",
    '}',
  ),
  'src/constants/apiRoutes.ts': lines(
    "export const API_ROUTES = { health: '/api/health' } as const;",
  ),
  'src/features/global-ui/Button/Button.tsx': lines(
    'export function Button() {',
    '  return (',
    '    <button type="button" className="bg-foreground text-background outline-none focus-visible:ring-2">',
    '      Go',
    '    </button>',
    '  );',
    '}',
  ),
  'src/features/health/health.service.ts': lines(
    "import { API_ROUTES } from '@/constants/apiRoutes';",
    "import { apiClient } from '@/lib/apiClient';",
    '',
    'export const healthService = {',
    '  fetchHealth: () => apiClient(API_ROUTES.health),',
    '};',
  ),
  'src/features/health/HealthPanel.tsx': lines(
    "import { Button } from '@/features/global-ui/Button/Button';",
    "import { healthService } from './health.service';",
    '',
    'export function HealthPanel() {',
    '  void healthService;',
    '  return <Button />;',
    '}',
  ),
  'src/features/health/health.server.ts': lines(
    "import 'server-only';",
    '',
    'export const VALUE = 1;',
  ),
  'src/features/health/types/health.enums.ts': lines(
    'export enum HealthStatus {',
    "  Ok = 'ok',",
    '}',
  ),
  'src/features/health/types/health.types.ts': lines(
    "import type { HealthStatus } from './health.enums';",
    '',
    'export interface Health {',
    '  status: HealthStatus;',
    '}',
  ),
  'src/features/health/tests/health.test.tsx': lines(
    "import { waitFor } from '@testing-library/react';",
    '',
    "it('waits', async () => {",
    '  await waitFor(() => expect(1).toBe(1));',
    '});',
  ),
};

export const ROWS: readonly GuardRow[] = [
  {
    id: 'DATA-016',
    title: 'Never call useSearchParams() at section or page level',
    scope: SOURCE,
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: "Read window.location.search in an effect or event handler, or isolate the one piece that needs it in its own <Suspense fallback={null}> and add that file to this row's allowlist with a reason.",
    find: findPattern(/\buseSearchParams\s*\(/g, 'blank', () => 'calls useSearchParams()'),
    fixtures: {
      violation: {
        'src/features/health/StatusFilter.tsx': lines(
          "'use client';",
          "import { useSearchParams } from 'next/navigation';",
          '',
          'export function StatusFilter() {',
          '  const params = useSearchParams();',
          "  return <p>{params.get('status')}</p>;",
          '}',
        ),
      },
      clean: {
        'src/features/health/StatusFilter.tsx': lines(
          "'use client';",
          "import { useEffect, useState } from 'react';",
          '',
          '// useSearchParams() is not called here: the value is read in an effect.',
          "const NOTE = 'useSearchParams()';",
          '',
          'export function StatusFilter() {',
          '  const [status, setStatus] = useState<string | null>(null);',
          '  useEffect(() => {',
          "    setStatus(new URLSearchParams(window.location.search).get('status'));",
          '  }, []);',
          '  return <p title={NOTE}>{status}</p>;',
          '}',
        ),
      },
    },
  },
  {
    id: 'DATA-019',
    title: 'next/dynamic and React.lazy are for two things only',
    scope: SOURCE,
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: "Import the component statically, or keep next/dynamic and React.lazy to a client-only dialog or a heavy widget with a same-size fallback and add that file to this row's allowlist with a reason.",
    find: findLazyLoading,
    fixtures: {
      violation: {
        'src/features/health/Chart.tsx': lines(
          "import dynamic from 'next/dynamic';",
          '',
          "export const Chart = dynamic(() => import('./ChartBody'));",
        ),
      },
      variants: [
        {
          'src/features/health/Chart.tsx': lines(
            "import * as React from 'react';",
            '',
            "export const Chart = React.lazy(() => import('./ChartBody'));",
          ),
        },
        {
          'src/features/health/Chart.tsx': lines(
            "import { lazy } from 'react';",
            '',
            "export const Chart = lazy(() => import('./ChartBody'));",
          ),
        },
      ],
      clean: {
        'src/features/health/Chart.tsx': lines(
          '// next/dynamic and React.lazy are not used here.',
          "const NAME = 'next/dynamic';",
          '',
          'export async function openChart() {',
          "  const { ChartBody } = await import('./ChartBody');",
          '  return { NAME, ChartBody };',
          '}',
        ),
      },
    },
  },
  {
    id: 'DATA-020',
    title: 'Content images go through next/image',
    scope: SOURCE,
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: 'Render the image with next/image instead of preloading the original with new Image().',
    find: findPattern(
      /\bnew\s+(?:window\s*\.\s*)?Image\s*\(/g,
      'blank',
      () => 'preloads an image with new Image()',
    ),
    fixtures: {
      violation: {
        'src/features/health/preload.ts': lines(
          'export function preload(url: string): void {',
          '  const image = new Image();',
          '  image.src = url;',
          '}',
        ),
      },
      variants: [
        {
          'src/features/health/preload.ts': lines('export const image = new window.Image();'),
        },
      ],
      clean: {
        'src/features/health/Hero.tsx': lines(
          "import Image from 'next/image';",
          '',
          "const NOTE = 'new Image()';",
          '',
          'export function Hero() {',
          '  return <Image alt={NOTE} src="/hero.png" width={1} height={1} />;',
          '}',
        ),
      },
    },
  },
  {
    id: 'DATA-039',
    title: 'Browser API calls use the configured apiClient',
    scope: SOURCE,
    exclude: [...TESTS, '**/*.service.{ts,tsx}'],
    requires: ['src/lib/apiClient.ts'],
    allowlist: [],
    fix: 'Import apiClient only from a *.service.ts or *.service.tsx file and have the hook or component call that service.',
    find: findApiClientImports,
    fixtures: {
      violation: {
        'src/features/health/HealthPanel.tsx': lines(
          "import { apiClient } from '@/lib/apiClient';",
          '',
          'export function HealthPanel() {',
          "  void apiClient('/x');",
          '  return null;',
          '}',
        ),
      },
      variants: [
        {
          'src/features/health/hooks/useHealth.ts': lines(
            "import { apiClient } from '../../../lib/apiClient';",
            '',
            "export const useHealth = () => apiClient('x');",
          ),
        },
        {
          'src/features/health/hooks/useHealth.ts': lines(
            "export const load = async () => (await import('@/lib/apiClient')).apiClient('x');",
          ),
        },
      ],
      clean: {
        'src/features/health/hooks/useHealth.ts': lines(
          "import { healthService } from '../health.service';",
          '',
          '// The hook calls the service, never apiClient.',
          'export const useHealth = () => healthService.fetchHealth();',
        ),
      },
    },
  },
  {
    id: 'DATA-044',
    title: 'Every API path is a constant in src/constants/apiRoutes.ts',
    scope: SOURCE,
    exclude: [...TESTS, ...STORIES, 'src/constants/apiRoutes.ts'],
    requires: ['src/constants/apiRoutes.ts'],
    allowlist: [],
    fix: 'Add the path as a constant or a builder function to src/constants/apiRoutes.ts and import it instead of writing an /api/ literal.',
    find: findApiLiterals,
    fixtures: {
      violation: {
        'src/features/health/useItem.ts': lines(
          "export const itemUrl = (id: string): string => '/api/items/' + id;",
        ),
      },
      variants: [
        {
          'src/features/health/useItem.ts': lines(
            'export const itemUrl = (id: string): string => `/api/items/${id}`;',
          ),
        },
      ],
      clean: {
        'src/features/health/note.ts': lines(
          '// GET /api/health is the health route.',
          'export const NOTE = 1;',
        ),
        'src/features/health/tests/api.test.ts': lines("export const ROUTE = '/api/health';"),
        'src/features/health/HealthPanel.stories.tsx': lines("export const ROUTE = '/api/health';"),
        'src/features/health/bridge.ts': lines("export { value } from '@/app/api/value';"),
      },
    },
  },
  {
    id: 'DATA-064',
    title: 'Server code never reads member cookies or headers',
    scope: SOURCE,
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: "Do not read cookies or headers on the server: move the logic to the client, or add the file to this row's allowlist with a reason if it must import next/headers.",
    find: findNextHeadersImports,
    fixtures: {
      violation: {
        'src/features/health/session.ts': lines(
          "import { cookies } from 'next/headers';",
          '',
          'export const session = async () => (await cookies()).get("s");',
        ),
      },
      variants: [
        {
          'src/features/health/session.ts': lines(
            "export const session = async () => (await import('next/headers')).cookies();",
          ),
        },
      ],
      clean: {
        'src/features/health/session.ts': lines(
          "// import { cookies } from 'next/headers' is not allowed here.",
          'export const session = (): string => document.cookie;',
        ),
      },
    },
  },
  {
    id: 'DATA-065',
    title: 'No loading.tsx under app/',
    scope: ['app/**/loading.{ts,tsx,js,jsx}'],
    exclude: [],
    requires: ['app/layout.tsx'],
    allowlist: [],
    fix: 'Delete the loading.tsx file under app/ and render the loading state inside the page.',
    find: findEveryFile,
    fixtures: {
      violation: {
        'app/loading.tsx': lines(
          'export default function Loading() {',
          '  return <p>Loading</p>;',
          '}',
        ),
      },
      variants: [
        {
          'app/(site)/blog/loading.tsx': lines(
            'export default function Loading() {',
            '  return null;',
            '}',
          ),
        },
      ],
      clean: {
        'src/features/health/loading.tsx': lines(
          'export function Loading() {',
          '  return null;',
          '}',
        ),
        'app/(site)/page.tsx': lines('export default function Page() {', '  return null;', '}'),
      },
    },
  },
  {
    id: 'DATA-059',
    title: 'Dates and prices go through the shared formatters',
    scope: SOURCE,
    exclude: [...TESTS, 'src/lib/formatDate.ts'],
    requires: [],
    allowlist: [],
    fix: 'Pass a timeZone option to the call, or use the shared formatters in src/lib/formatDate.ts.',
    find: findUnpinnedLocaleCalls,
    fixtures: {
      violation: {
        'src/features/health/dates.ts': lines(
          "export const label = (date: Date): string => date.toLocaleDateString('en-US');",
        ),
      },
      variants: [
        {
          'src/features/health/dates.ts': lines(
            'export const label = (date: Date): string => date.toLocaleTimeString();',
          ),
        },
        {
          'src/features/health/dates.ts': lines(
            "export const label = (date: Date, options: Intl.DateTimeFormatOptions): string => date.toLocaleString('en', options);",
          ),
        },
      ],
      clean: {
        'src/features/health/dates.ts': lines(
          'export const label = (date: Date): string =>',
          "  date.toLocaleDateString('en-US', { year: 'numeric', timeZone: 'UTC' });",
          "export const note = 'toLocaleDateString()';",
        ),
        'src/lib/formatDate.ts': lines(
          'export const formatDate = (date: Date): string => date.toLocaleDateString(undefined);',
        ),
      },
    },
  },
  {
    id: 'STRUCT-013',
    title: 'Server-only modules import server-only',
    scope: ['src/**/*.server.{ts,tsx}', 'app/**/*.server.{ts,tsx}'],
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: "Make import 'server-only' the first statement of the module.",
    find: findMissingServerOnly,
    fixtures: {
      violation: {
        'src/features/health/health.server.ts': lines('export const VALUE = 1;'),
      },
      variants: [
        {
          'src/features/health/health.server.ts': lines(
            "import { VALUE } from './other';",
            "import 'server-only';",
            '',
            'export const DOUBLE = VALUE * 2;',
          ),
        },
      ],
      clean: {
        'src/features/health/health.server.ts': lines(
          '// A server-only module.',
          'import "server-only";',
          '',
          'export const VALUE = 1;',
        ),
      },
    },
  },
  {
    id: 'STRUCT-014',
    title: 'Import boundaries are tested',
    scope: ['src/**/*.{ts,tsx}'],
    exclude: [...TESTS, ...STORIES],
    requires: [],
    allowlist: [],
    fix: 'Move the shared piece to src/lib, src/types, src/constants or global-ui, or add the feature pair to the allowed pairs of this row with a reason.',
    find: findBoundaryBreaks,
    fixtures: {
      violation: {
        'src/features/shipments/ShipmentPanel.tsx': lines(
          "import { useStock } from '@/features/inventory/hooks/useStock';",
          '',
          'export const ShipmentPanel = () => useStock();',
        ),
      },
      variants: [
        {
          'src/features/shipments/ShipmentPanel.tsx': lines(
            "import { useStock } from '../inventory/hooks/useStock';",
            '',
            'export const ShipmentPanel = () => useStock();',
          ),
        },
        {
          'src/lib/formatStock.ts': lines(
            "import type { Stock } from '@/features/inventory/types/stock.types';",
            '',
            'export type Label = Stock;',
          ),
        },
        {
          'src/types/shared.ts': lines(
            "export type { Health } from '../features/health/types/health.types';",
          ),
        },
        {
          'src/providers/Providers.tsx': lines(
            "import { HealthPanel } from '@/features/health/HealthPanel';",
            '',
            'export const Providers = HealthPanel;',
          ),
        },
        {
          'src/constants/limits.ts': lines(
            "export { VALUE } from '@/features/health/health.server';",
          ),
        },
        {
          'src/lib/appImport.ts': lines("import '../../app/globals.css';"),
        },
        {
          'src/features/global-ui/Button/Reach.tsx': lines(
            "import { HealthPanel } from '@/features/health/HealthPanel';",
            '',
            'export const Reach = HealthPanel;',
          ),
        },
      ],
      clean: {
        'src/features/shipments/ShipmentPanel.tsx': lines(
          "import { Button } from '@/features/global-ui/Button/Button';",
          "import { useShipment } from './hooks/useShipment';",
          '',
          'export const ShipmentPanel = () => (useShipment(), <Button />);',
        ),
        'src/features/shipments/tests/cross.test.ts': lines(
          "import { useStock } from '@/features/inventory/hooks/useStock';",
          '',
          'export const x = useStock;',
        ),
        'src/features/shipments/ShipmentPanel.stories.tsx': lines(
          "import { useStock } from '../inventory/hooks/useStock';",
          '',
          'export const x = useStock;',
        ),
        'app/inventory/page.tsx': lines(
          "import { HealthPanel } from '@/features/health/HealthPanel';",
          '',
          'export default HealthPanel;',
        ),
      },
    },
  },
  {
    id: 'STRUCT-027',
    title: '*.enums.ts and *.types.ts hold no runtime values',
    scope: ['src/**/*.enums.ts', 'src/**/*.types.ts'],
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: 'Move the runtime value out: constants to constants/, functions and classes to utils/ or src/lib, and keep only enums in *.enums.ts and only types in *.types.ts.',
    find: findRuntimeValuesInTypeFiles,
    fixtures: {
      violation: {
        'src/features/health/types/health.enums.ts': lines(
          'export enum HealthStatus {',
          "  Ok = 'ok',",
          '}',
          '',
          'export const PAGE_SIZE = 10;',
        ),
      },
      variants: [
        {
          'src/features/health/types/health.types.ts': lines(
            'export function isHealth(value: unknown): boolean {',
            '  return value !== null;',
            '}',
          ),
        },
        {
          'src/features/health/types/health.types.ts': lines(
            'export class HealthError extends Error {}',
          ),
        },
        {
          'src/features/health/types/health.types.ts': lines(
            'export enum Kind {',
            "  A = 'a',",
            '}',
          ),
        },
        {
          'src/features/health/types/health.enums.ts': lines("export type Label = 'a' | 'b';"),
        },
        {
          'src/features/health/types/health.enums.ts': lines('export default 1;'),
        },
        {
          'src/features/health/types/health.types.ts': lines("export * from './health.enums';"),
        },
      ],
      clean: {
        'src/features/health/types/health.enums.ts': lines(
          'export enum HealthStatus {',
          "  Ok = 'ok',",
          '}',
          '',
          'export const enum Level {',
          '  Low = 1,',
          '}',
        ),
        'src/features/health/types/health.types.ts': lines(
          "import type { HealthStatus } from './health.enums';",
          '',
          'export type Handler = {',
          '  type: string;',
          '  run: () => void;',
          '};',
          '',
          'export interface Health {',
          '  readonly status: HealthStatus;',
          '}',
          '',
          "export type { HealthStatus } from './health.enums';",
        ),
      },
    },
  },
  {
    id: 'TYPES-029',
    title: 'No per-assertion timeout on waitFor and its relatives',
    scope: TEST_FILES,
    exclude: [],
    requires: [],
    allowlist: [],
    fix: 'Remove the timeout option so the assertion uses the deadline of the test setup, and use fake timers to wait on a real debounce.',
    find: findTimeoutOptions,
    fixtures: {
      violation: {
        'src/features/health/tests/wait.test.tsx': lines(
          "import { waitFor } from '@testing-library/react';",
          '',
          "it('waits', async () => {",
          '  await waitFor(() => expect(1).toBe(1), { timeout: 100 });',
          '});',
        ),
      },
      variants: [
        {
          'src/features/health/tests/wait.test.tsx': lines(
            "it('finds', async () => {",
            "  await screen.findByText('a', {}, { timeout: 50 });",
            '});',
          ),
        },
        {
          'src/features/health/tests/wait.test.tsx': lines(
            "it('polls', async () => {",
            '  await expect.poll(() => 1, { timeout: 10 }).toBe(1);',
            '});',
          ),
        },
        {
          'tests/wait.test.ts': lines(
            "it('removes', async () => {",
            '  await waitForElementToBeRemoved(() => node, { timeout: 5 });',
            '});',
          ),
        },
        {
          'src/features/health/tests/wait.test.tsx': lines(
            "it('finds all', async () => {",
            "  await screen.findAllByRole('row', {}, { interval: 5, timeout });",
            '});',
          ),
        },
      ],
      clean: {
        'src/features/health/tests/wait.test.tsx': lines(
          "it('waits', async () => {",
          '  await waitFor(() => expect(1).toBe(1));',
          "  await screen.findByText('a');",
          "  const note = 'waitFor(fn, { timeout: 5 })';",
          '  expect(note).toBeTruthy();',
          '});',
        ),
      },
    },
  },
  {
    id: 'TYPES-015',
    title: 'A switch over a union or enum ends in a never check',
    scope: SOURCE,
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: 'Replace the switch with a Record keyed by the union, or end it with a default clause that assigns the value to a never variable or calls exhaustiveFallback.',
    find: findNonExhaustiveSwitches,
    fixtures: {
      violation: {
        'src/features/health/label.ts': lines(
          "export type Kind = 'a' | 'b';",
          '',
          'export function label(kind: Kind): string {',
          '  switch (kind) {',
          "    case 'a':",
          "      return 'A';",
          "    case 'b':",
          "      return 'B';",
          '  }',
          '}',
        ),
      },
      variants: [
        {
          'src/features/health/label.ts': lines(
            'export function label(kind: string): string {',
            '  switch (kind) {',
            "    case 'a':",
            "      return 'A';",
            '    default:',
            "      return 'other';",
            '  }',
            '}',
          ),
        },
        {
          'src/features/health/label.ts': lines(
            'export function label(kind: string, inner: string): string {',
            '  switch (kind) {',
            "    case 'a': {",
            '      switch (inner) {',
            "        case 'x':",
            "          return 'X';",
            '      }',
            "      return 'A';",
            '    }',
            '    default: {',
            '      const unreachable: never = kind;',
            '      return unreachable;',
            '    }',
            '  }',
            '}',
          ),
        },
      ],
      clean: {
        'src/features/health/label.ts': lines(
          "import { exhaustiveFallback } from '@/lib/exhaustiveFallback';",
          '',
          "export type Kind = 'a' | 'b';",
          '',
          "// switch (kind) in a comment and 'switch (x) {' in a string are not switches.",
          "export const NOTE = 'switch (x) { case 1: }';",
          '',
          'export function label(kind: Kind): string {',
          '  switch (kind) {',
          "    case 'a':",
          "      return 'A';",
          "    case 'b':",
          "      return 'B';",
          '    default: {',
          '      const unreachable: never = kind;',
          '      return exhaustiveFallback(unreachable);',
          '    }',
          '  }',
          '}',
        ),
      },
    },
  },
  {
    id: 'UI-022',
    title: 'Keep one keyboard focus style',
    scope: SOURCE,
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: 'Add a focus-visible: style or FOCUS_RING_CLASSES to the same className as outline-none or outline-0, or drop the outline utility.',
    find: findBareOutlineRemoval,
    fixtures: {
      violation: {
        'src/features/health/Field.tsx': lines(
          'export const Field = () => <input className="outline-none px-2" />;',
        ),
      },
      variants: [
        {
          'src/features/health/Field.tsx': lines("export const FIELD = cn('outline-0 px-2');"),
        },
        {
          'src/features/health/Field.tsx': lines("export const FIELD_CLASSES = 'outline-none';"),
        },
        {
          'src/features/health/Field.tsx': lines(
            "export const Field = ({ on }: { on: boolean }) => <input className={on ? 'outline-none' : 'px-1'} />;",
          ),
        },
      ],
      clean: {
        'src/features/health/Field.tsx': lines(
          'export const A = () => <input className="outline-none focus-visible:ring-2" />;',
          "export const B = () => <input className={cn('outline-none', FOCUS_RING_CLASSES)} />;",
          'export const C = () => <input className="outline-none focus:ring-2" />;',
          'export const D = () => <input className="px-2" data-note="outline-none" />;',
          'export const E = () => <input className="hover:outline-none px-2" />;',
        ),
      },
    },
  },
  {
    id: 'UI-005',
    title: 'Every utility class exists in the Tailwind output',
    scope: SOURCE,
    exclude: TESTS,
    requires: ['app/globals.css'],
    allowlist: [],
    fix: 'Use a utility Tailwind generates: a color token defined in @theme in app/globals.css, a text size of the scale or of @theme, or add the missing token to @theme.',
    find: findUnknownUtilities,
    fixtures: {
      violation: {
        'src/features/health/Card.tsx': lines(
          'export const Card = () => <p className="text-md">Hi</p>;',
        ),
      },
      variants: [
        {
          'src/features/health/Card.tsx': lines(
            'export const Card = () => <p className="bg-brand-500">Hi</p>;',
          ),
        },
        {
          'src/features/health/Card.tsx': lines(
            'export const Card = () => <p className="text-white">Hi</p>;',
          ),
        },
        {
          'src/features/health/Card.tsx': lines(
            "export const Card = () => <p className={cn('px-2', 'border-gray-200')}>Hi</p>;",
          ),
        },
        {
          'src/features/health/Card.tsx': lines(
            "export const CARD_CLASSES = 'md:hover:ring-brand';",
          ),
        },
      ],
      clean: {
        'src/features/health/Card.tsx': lines(
          'export const Card = () => (',
          '  <p',
          '    data-testid="text-md"',
          '    className="text-lead bg-background text-foreground/80 border-foreground md:text-sm hover:bg-foreground data-[open]:bg-foreground border-t-2 text-center text-balance ring-2 ring-offset-2 outline-2 fill-current stroke-2 divide-y bg-[#fff] text-[length:var(--x)] bg-transparent [&>p]:px-2"',
          '  >',
          '    Hi',
          '  </p>',
          ');',
          'export const dynamicClass = (size: string): string => `text-${size} px-2`;',
        ),
      },
    },
  },
  {
    id: 'UI-015',
    title: 'A page has exactly one main, owned by the root layout',
    scope: SOURCE,
    exclude: [...TESTS, ...STORIES],
    requires: ['app/layout.tsx'],
    allowlist: [],
    fix: 'Keep exactly one main element, in app/layout.tsx, and use a div or section everywhere else.',
    find: findMainLandmarks,
    fixtures: {
      violation: {
        'app/about/page.tsx': lines(
          'export default function About() {',
          '  return <main>About</main>;',
          '}',
        ),
      },
      variants: [
        {
          'app/layout.tsx': lines(
            'export default function RootLayout({ children }: { children: unknown }) {',
            '  return <body>{children}</body>;',
            '}',
          ),
        },
        {
          'app/layout.tsx': lines(
            'export default function RootLayout() {',
            '  return (',
            '    <body>',
            '      <main />',
            '      <main />',
            '    </body>',
            '  );',
            '}',
          ),
        },
        {
          'src/features/health/Wrap.tsx': lines('export const Wrap = () => <div role="main" />;'),
        },
      ],
      clean: {
        'app/about/page.tsx': lines(
          'export default function About() {',
          '  return <section>About</section>;',
          '}',
        ),
        'src/features/health/Wrap.tsx': lines(
          "export const HTML = '<main>';",
          '// <main> is only in app/layout.tsx.',
        ),
        'src/features/health/Wrap.stories.tsx': lines('export const Story = () => <main />;'),
      },
    },
  },
  {
    id: 'UI-014',
    title: 'A full-screen page shell uses min-h-dvh',
    scope: SOURCE,
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: 'Use min-h-dvh instead of min-h-screen on the full-screen page shell.',
    find: findPattern(/(?<![\w-])min-h-screen(?![\w-])/g, 'code', () => 'uses min-h-screen'),
    fixtures: {
      violation: {
        'app/about/page.tsx': lines(
          'export default function About() {',
          '  return <div className="min-h-screen">About</div>;',
          '}',
        ),
      },
      variants: [
        {
          'app/about/page.tsx': lines('export default () => <div className="md:min-h-screen" />;'),
        },
        {
          'app/about/page.tsx': lines("export const SHELL = cn('min-h-screen', 'px-2');"),
        },
      ],
      clean: {
        'app/about/page.tsx': lines(
          '// min-h-screen is the old shell class.',
          'export default function About() {',
          '  return <div className="min-h-dvh min-h-screen-x">About</div>;',
          '}',
        ),
      },
    },
  },
  {
    id: 'DATA-042',
    title: 'Environment variables are read in one module',
    scope: SOURCE,
    exclude: TESTS,
    requires: ['src/lib/env.ts'],
    allowlist: [],
    fix: 'Read the variable in src/lib/env.ts and import its typed value from there.',
    find: findEnvReads,
    fixtures: {
      violation: {
        'src/features/health/useEnv.ts': lines(
          'export const url = process.env.NEXT_PUBLIC_API_BASE_URL;',
        ),
      },
      variants: [
        {
          'src/features/health/useEnv.ts': lines(
            'const { SECRET } = process.env;',
            'export const secret = SECRET;',
          ),
        },
        {
          'src/features/health/useEnv.ts': lines(
            'export const read = (name: string) => process.env[name];',
          ),
        },
        {
          'src/lib/env.ts': lines('export const read = (name: string) => process.env[name];'),
        },
      ],
      clean: {
        'src/features/health/useEnv.ts': lines(
          "import { API_BASE_URL } from '@/lib/env';",
          '',
          '// process.env.SECRET is not read here.',
          "export const isProduction = process.env.NODE_ENV === 'production';",
          'export const url = API_BASE_URL;',
        ),
      },
    },
  },
  {
    id: 'ACCESS-011',
    title: 'A new third-party origin goes into the CSP',
    scope: ['next.config.ts'],
    exclude: [],
    requires: ['next.config.ts'],
    allowlist: [],
    fix: "Edit the Content-Security-Policy in next.config.ts so script-src and default-src carry no 'unsafe-eval', img-src allows https: and not http:, and upgrade-insecure-requests is set.",
    find: findWeakCsp,
    fixtures: {
      violation: {
        'next.config.ts': nextConfig(
          replaceDirective('script-src', "script-src 'self' 'unsafe-inline' 'unsafe-eval'"),
        ),
      },
      variants: [
        {
          'next.config.ts': nextConfig(
            replaceDirective('default-src', "default-src 'self' 'unsafe-eval'"),
          ),
        },
        {
          'next.config.ts': nextConfig(replaceDirective('img-src', "img-src 'self' https: http:")),
        },
        {
          'next.config.ts': nextConfig(replaceDirective('img-src', "img-src 'self' data:")),
        },
        {
          'next.config.ts': nextConfig(replaceDirective('upgrade-insecure-requests', undefined)),
        },
        {
          'next.config.ts': nextConfig(replaceDirective('script-src', undefined)),
        },
        {
          'next.config.ts': nextConfig(CLEAN_CSP, 'Content-Security-Policy-Report-Only'),
        },
      ],
      clean: {
        'next.config.ts': nextConfig([
          ...CLEAN_CSP,
          "connect-src 'self' https://api.example.com",
          "frame-src 'none'",
        ]),
      },
    },
  },
  {
    id: 'ACCESS-014',
    title: 'Every third-party script has a recorded integrity decision',
    scope: ['next.config.ts'],
    exclude: [],
    requires: ['next.config.ts'],
    allowlist: [],
    fix: 'Keep the Content-Security-Policy in next.config.ts within the same limits and record each external script origin in docs/architecture/third-party-origins.md in the same change.',
    find: findWeakCsp,
    fixtures: {
      violation: {
        'next.config.ts': nextConfig(
          replaceDirective('img-src', "img-src 'self' https: http://cdn.example.com"),
        ),
      },
      variants: [
        {
          'next.config.ts': nextConfig(
            replaceDirective(
              'script-src',
              "script-src 'self' https://cdn.example.com 'unsafe-eval'",
            ),
          ),
        },
        {
          'next.config.ts': nextConfig(replaceDirective('upgrade-insecure-requests', undefined)),
        },
      ],
      clean: {
        'next.config.ts': nextConfig([
          ...replaceDirective('script-src', "script-src 'self' https://cdn.example.com"),
        ]),
      },
    },
  },
  {
    id: 'CF-019',
    title:
      'HSTS is set at the edge only (CF-019), next.config sets no Strict-Transport-Security header',
    scope: ['next.config.ts'],
    exclude: [],
    requires: ['next.config.ts'],
    allowlist: [],
    fix: 'Remove the Strict-Transport-Security header from next.config.ts (CF-019) and set HSTS in the Cloudflare zone settings.',
    find: findHstsHeader,
    fixtures: {
      violation: {
        'next.config.ts': lines(
          nextConfig(CLEAN_CSP).trimEnd(),
          "export const hsts = { key: 'Strict-Transport-Security', value: 'max-age=63072000' };",
        ),
      },
      variants: [
        {
          'next.config.ts': lines(
            nextConfig(CLEAN_CSP).trimEnd(),
            'export const hsts = { key: "strict-transport-security", value: "max-age=1" };',
          ),
        },
      ],
      clean: {
        'next.config.ts': lines(
          nextConfig(CLEAN_CSP).trimEnd(),
          '// HSTS is set at the edge: no Strict-Transport-Security header here.',
        ),
      },
    },
  },
  {
    id: 'DATA-072',
    title: 'A form field is read in render with useWatch, never with watch()',
    scope: SOURCE,
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: 'Read the field with useWatch({ control, name }); watch(callback) in an effect and getValues in an event handler stay allowed.',
    find: findWatchInRender,
    fixtures: {
      violation: {
        'src/features/health/PlanForm.tsx': lines(
          "import { useForm } from 'react-hook-form';",
          '',
          'export function PlanForm() {',
          '  const { register, watch } = useForm<{ plan: string }>();',
          "  const plan = watch('plan');",
          "  return <input {...register('plan')} data-plan={plan} />;",
          '}',
        ),
      },
      variants: [
        {
          'src/features/health/PlanForm.tsx': lines(
            "import { useForm } from 'react-hook-form';",
            '',
            'export function PlanForm() {',
            '  const form = useForm<{ plan: string }>();',
            "  const plan = form.watch('plan');",
            '  return <p>{plan}</p>;',
            '}',
          ),
        },
        {
          'src/features/health/PlanForm.tsx': lines(
            "import { useForm } from 'react-hook-form';",
            '',
            'export function PlanForm() {',
            '  const { watch } = useForm<{ plan: string }>();',
            '  const values = watch();',
            '  return <p>{JSON.stringify(values)}</p>;',
            '}',
          ),
        },
        {
          'src/features/health/PlanForm.tsx': lines(
            "import { useForm } from 'react-hook-form';",
            '',
            'export function PlanForm() {',
            '  const { watch } = useForm<{ plan: string; seats: number }>();',
            "  const [plan, seats] = watch(['plan', 'seats']);",
            '  return <p>{plan}{seats}</p>;',
            '}',
          ),
        },
      ],
      clean: {
        'src/features/health/PlanForm.tsx': lines(
          "import { useEffect } from 'react';",
          "import { useForm, useWatch } from 'react-hook-form';",
          '',
          'type Source = { watch(name: string): string };',
          '',
          'function watch(id: string): string {',
          '  return id;',
          '}',
          '',
          'export function PlanForm({ onChange, save }: { onChange: () => void; save: (v: unknown) => void }) {',
          '  const form = useForm<{ plan: string }>();',
          '  const { control, watch: subscribe } = form;',
          "  const plan = useWatch({ control, name: 'plan' });",
          '  useEffect(() => {',
          '    const inline = subscribe((values) => console.info(values));',
          '    const named = form.watch(onChange);',
          '    const delayed = subscribe(debounce((values) => save(values), 300));',
          '    return () => {',
          '      inline.unsubscribe();',
          '      named.unsubscribe();',
          '      delayed.unsubscribe();',
          '    };',
          '  }, [form, subscribe, onChange, save]);',
          "  // watch('plan') in a comment is not a call.",
          '  return <p>{plan} {watch(plan)} Lessons to watch (3)</p>;',
          '}',
        ),
        'src/features/health/Other.ts': lines(
          "export const read = (source: { watch: (name: string) => string }) => source.watch('x');",
        ),
      },
    },
  },
  {
    id: 'DATA-073',
    title: 'Every reset of a form passes keepFieldsRef: true',
    scope: SOURCE,
    exclude: TESTS,
    requires: [],
    allowlist: [],
    fix: 'Call reset(values, { keepFieldsRef: true }), or reset(undefined, { keepFieldsRef: true }) to return to the default values.',
    find: findResetWithoutKeepFieldsRef,
    fixtures: {
      violation: {
        'src/features/health/PlanForm.tsx': lines(
          "import { useForm } from 'react-hook-form';",
          '',
          'export function PlanForm() {',
          '  const { register, handleSubmit, reset, formState: { errors } } = useForm<PlanInput>({ resolver });',
          "  return <button onClick={() => reset({ plan: 'free' })}>{errors.plan?.message}</button>;",
          '}',
        ),
      },
      variants: [
        {
          'src/features/health/PlanForm.tsx': lines(
            "import { useForm } from 'react-hook-form';",
            '',
            'export function PlanForm() {',
            '  const form = useForm<{ plan: string }>();',
            '  return <button onClick={() => form.reset()}>Reset</button>;',
            '}',
          ),
        },
        {
          'src/features/health/PlanForm.tsx': lines(
            "import { useForm } from 'react-hook-form';",
            '',
            'export function PlanForm() {',
            '  const { reset: resetForm } = useForm<{ plan: string }>();',
            '  const options = { keepFieldsRef: true };',
            "  return <button onClick={() => resetForm({ plan: 'free' }, options)}>Reset</button>;",
            '}',
          ),
        },
        {
          'src/features/health/PlanForm.tsx': lines(
            "import { useForm } from 'react-hook-form';",
            '',
            'export function PlanForm() {',
            '  const form = useForm<{ plan: string }>();',
            '  const { reset } = form;',
            "  return <button onClick={() => reset({ plan: 'free' })}>Reset</button>;",
            '}',
          ),
        },
        {
          'src/features/health/PlanForm.tsx': lines(
            "import { useForm } from 'react-hook-form';",
            "import type { UseFormReturn } from 'react-hook-form';",
            '',
            'export function PlanForm() {',
            '  const form: UseFormReturn<{ plan: string }> = useForm<{ plan: string }>();',
            '  return <button onClick={() => form.reset()}>Reset</button>;',
            '}',
          ),
        },
      ],
      clean: {
        'src/features/health/PlanForm.tsx': lines(
          "import { useImperativeHandle } from 'react';",
          "import { useForm } from 'react-hook-form';",
          '',
          'type Handle = { reset(): void };',
          '',
          'export function PlanForm({ ref }: { ref: React.Ref<Handle> }) {',
          '  const form = useForm<{ plan: string }>();',
          '  const { reset } = form;',
          '  useImperativeHandle(ref, () => ({',
          '    reset() {',
          '      form.reset(undefined, { keepFieldsRef: true });',
          '    },',
          '  }));',
          "  // reset({ plan: 'x' }) in a comment is not a call.",
          '  return (',
          '    <>',
          "      <button onClick={() => reset({ plan: 'free' }, { keepFieldsRef: true })}>A</button>",
          '      <button onClick={() => form.reset(undefined, { keepFieldsRef: true })}>B</button>',
          "      <button onClick={() => form.reset({ plan: 'x' }, { keepValues: true })}>C</button>",
          '      <p>Press reset (twice)</p>',
          '    </>',
          '  );',
          '}',
          '',
          'export function SaveButton() {',
          '  const { reset } = useMutation({ mutationFn: save });',
          '  return <button onClick={() => reset()}>Reset</button>;',
          '}',
          '',
          'export function ContactButton() {',
          '  const { reset } = useContactFormMutation();',
          '  return <button onClick={() => reset()}>Reset</button>;',
          '}',
          '',
          'export function WizardButton() {',
          '  const { reset } = useFormWizardStore();',
          '  return <button onClick={() => reset()}>Reset</button>;',
          '}',
        ),
        'src/features/health/Other.ts': lines(
          'export const reset = (value: number) => value;',
          'export const again = reset(1);',
        ),
      },
    },
  },
];
