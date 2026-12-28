// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { BASE_FILES, ROWS } from './guardRows';
import { formatFinding, runGuard, toFileMap } from './guardRunner';
import type { FileMap, Finding, GuardRow } from './guardRunner';
import { readProjectFiles } from './guardSource';

// The test file is template/src/lib/tests/, so the project root is three levels up.
const PROJECT_ROOT = resolve(import.meta.dirname, '../../..');

const EXPECTED_ROW_IDS = [
  'DATA-016',
  'DATA-019',
  'DATA-020',
  'DATA-039',
  'DATA-044',
  'DATA-064',
  'DATA-065',
  'DATA-059',
  'STRUCT-013',
  'STRUCT-014',
  'STRUCT-027',
  'TYPES-029',
  'TYPES-015',
  'UI-022',
  'UI-005',
  'UI-015',
  'UI-014',
  'DATA-042',
  'ACCESS-011',
  'ACCESS-014',
  'CF-019',
  'DATA-072',
  'DATA-073',
];

const project = (overlay: FileMap): Map<string, string> => toFileMap({ ...BASE_FILES, ...overlay });

const run = (rows: readonly GuardRow[], files: Map<string, string>): Finding[] =>
  runGuard(rows, files);

const report = (findings: readonly Finding[]): string[] => findings.map(formatFinding);

describe('guard rows', () => {
  it('ships the expected rows once each', () => {
    expect(ROWS.map((row) => row.id)).toEqual(EXPECTED_ROW_IDS);
  });

  it.each(ROWS)('$id ships an empty allowlist, a one sentence fix and fixtures', (row) => {
    expect(row.allowlist).toEqual([]);
    expect(row.fix).toMatch(/^[A-Z].*\.$/);
    expect(row.fix).not.toContain('—');
    expect(row.title.length).toBeGreaterThan(0);
    expect(row.scope.length).toBeGreaterThan(0);
    expect(Object.keys(row.fixtures.violation).length).toBeGreaterThan(0);
    expect(Object.keys(row.fixtures.clean).length).toBeGreaterThan(0);
  });

  it('keeps the base project clean for every row', () => {
    expect(report(run(ROWS, toFileMap(BASE_FILES)))).toEqual([]);
  });
});

describe('guard meta-tests', () => {
  it.each(ROWS)('$id reports its planted violation with the rule id and the fix', (row) => {
    const findings = run([row], project(row.fixtures.violation));
    const violations = findings.filter(
      (finding) => finding.ruleId === row.id && finding.kind === 'violation',
    );
    expect(violations.length, `no finding for ${row.id}`).toBeGreaterThan(0);
    for (const violation of violations) {
      const text = formatFinding(violation);
      expect(text).toContain(row.id);
      expect(text).toContain(row.fix);
    }
  });

  it.each(ROWS)('$id reports every planted variant', (row) => {
    for (const variant of row.fixtures.variants ?? []) {
      const findings = run([row], project(variant));
      expect(
        findings.some((finding) => finding.kind === 'violation'),
        `${row.id} missed a variant: ${Object.keys(variant).join(', ')}`,
      ).toBe(true);
    }
  });

  it.each(ROWS)('$id passes its clean fixture, and so does every other row', (row) => {
    expect(report(run(ROWS, project(row.fixtures.clean)))).toEqual([]);
  });

  it.each(ROWS)('$id reports a stale allowlist entry on a clean project', (row) => {
    const stale = { ...row, allowlist: [{ key: 'src/gone/Removed.ts', reason: 'planted' }] };
    const findings = run([stale], project(row.fixtures.clean));
    expect(findings).toHaveLength(1);
    expect(findings[0]?.ruleId).toBe(row.id);
    expect(findings[0]?.kind).toBe('stale-allowlist');
    expect(formatFinding(findings[0] as Finding)).toContain('src/gone/Removed.ts');
  });

  it.each(ROWS)(
    '$id lets an allowlist entry silence its violation and is then not stale',
    (row) => {
      const files = project(row.fixtures.violation);
      const first = run([row], files).find((finding) => finding.kind === 'violation');
      expect(first, `no finding for ${row.id}`).toBeDefined();
      const entries = [
        ...new Set(
          run([row], files)
            .filter((finding) => finding.kind === 'violation')
            .map((finding) => finding.key),
        ),
      ].map((key) => ({ key, reason: 'planted' }));
      expect(report(run([{ ...row, allowlist: entries }], files))).toEqual([]);
    },
  );

  it.each(ROWS.filter((row) => row.requires.length > 0))(
    '$id fails when a file it requires is absent',
    (row) => {
      for (const required of row.requires) {
        const files = project(row.fixtures.clean);
        files.delete(required);
        const findings = run([row], files);
        expect(findings.map((finding) => finding.kind)).toEqual(['missing-file']);
        expect(findings[0]?.file).toBe(required);
        expect(formatFinding(findings[0] as Finding)).toContain(row.id);
      }
    },
  );

  it('does not flag the same fixture twice across rows by accident', () => {
    // A violation overlay is built for one row, so it names that row id in at least one finding.
    for (const row of ROWS) {
      const ids = new Set(
        run(ROWS, project(row.fixtures.violation)).map((finding) => finding.ruleId),
      );
      expect(ids.has(row.id)).toBe(true);
    }
  });
});

describe('real project scan', () => {
  const files = readProjectFiles(PROJECT_ROOT);
  const findings = run(ROWS, files);

  it('discovers the project files', () => {
    expect(files.has('app/layout.tsx')).toBe(true);
    expect(files.has('next.config.ts')).toBe(true);
  });

  it.each(ROWS)('$id finds no violation in the project', (row) => {
    expect(report(findings.filter((finding) => finding.ruleId === row.id))).toEqual([]);
  });
});

describe('rule citations', () => {
  // TYPES-033: a `Check: guard-test row <ID>` line in .ai/rules names a row that exists.
  const rulesDir = resolve(PROJECT_ROOT, '.ai/rules');
  const ruleFiles = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? ruleFiles(resolve(dir, entry.name)) : [resolve(dir, entry.name)],
    );
  const cited = ruleFiles(rulesDir)
    .filter((file) => file.endsWith('.md'))
    .flatMap((file) =>
      [
        ...readFileSync(file, 'utf8').matchAll(
          /(?:guard-test rows? ([A-Z]+-\d{3})\b|([A-Z]+-\d{3}) guard-test rows?\b)/g,
        ),
      ].map((match) => match[1] ?? match[2] ?? ''),
    );

  it('finds citations to check', () => {
    expect(cited.length).toBeGreaterThan(0);
  });

  it('cites only rows that exist in guardRows.ts', () => {
    const missing = [...new Set(cited)].filter((id) => !ROWS.some((row) => row.id === id));
    expect(missing).toEqual([]);
  });
});
