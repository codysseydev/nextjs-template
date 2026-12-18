import { matchesGlob, prepareFile } from './guardSource';
import type { SourceFile } from './guardSource';

/** A file map keyed by POSIX path relative to the project root. */
export type FileMap = Readonly<Record<string, string>>;

export interface AllowEntry {
  /** A file path or glob. A row may match on another key (STRUCT-014 uses `from -> to`). */
  readonly key: string;
  readonly reason: string;
}

export interface Violation {
  readonly file: string;
  readonly line: number;
  readonly detail: string;
  /** What an allowlist entry matches. Defaults to `file`. */
  readonly key?: string;
}

export interface GuardContext {
  readonly paths: readonly string[];
  readonly read: (path: string) => SourceFile | undefined;
}

export type Find = (files: readonly SourceFile[], context: GuardContext) => readonly Violation[];

export interface RowFixtures {
  /** Overlay on the clean base project. It must make this row report at least one violation. */
  readonly violation: FileMap;
  /** More planted violations, each overlaid on the base on its own. Each must be reported. */
  readonly variants?: readonly FileMap[];
  /** Overlay on the clean base project. No row may report anything. It holds the near misses of the pattern. */
  readonly clean: FileMap;
}

export interface GuardRow {
  readonly id: string;
  readonly title: string;
  /** Globs of the files the row scans. */
  readonly scope: readonly string[];
  /** Globs removed from the scope. */
  readonly exclude: readonly string[];
  /** Files the rule needs. The row fails when one is absent. */
  readonly requires: readonly string[];
  readonly allowlist: readonly AllowEntry[];
  readonly fix: string;
  readonly find: Find;
  readonly fixtures: RowFixtures;
}

export interface Finding {
  readonly ruleId: string;
  readonly title: string;
  readonly kind: 'violation' | 'stale-allowlist' | 'missing-file';
  readonly file: string;
  readonly line: number;
  readonly key: string;
  readonly message: string;
  readonly fix: string;
}

export function formatFinding(finding: Finding): string {
  return `${finding.ruleId} ${finding.file}:${finding.line} ${finding.message}\n  Rule: ${finding.title}\n  Fix: ${finding.fix}`;
}

export function toFileMap(files: FileMap): Map<string, string> {
  return new Map(Object.entries(files));
}

function runRow(
  row: GuardRow,
  paths: readonly string[],
  read: GuardContext['read'],
): readonly Finding[] {
  const findings: Finding[] = [];
  const finding = (
    kind: Finding['kind'],
    file: string,
    line: number,
    key: string,
    message: string,
    fix: string,
  ): Finding => ({ ruleId: row.id, title: row.title, kind, file, line, key, message, fix });

  const missing = row.requires.filter((path) => !paths.includes(path));
  for (const path of missing) {
    findings.push(
      finding(
        'missing-file',
        path,
        1,
        path,
        `the file ${path} does not exist, and this rule reads it`,
        `Create ${path}, or fix the path in the ${row.id} row.`,
      ),
    );
  }
  if (missing.length > 0) return findings;

  const scoped = paths
    .filter(
      (path) =>
        row.scope.some((glob) => matchesGlob(path, glob)) &&
        !row.exclude.some((glob) => matchesGlob(path, glob)),
    )
    .flatMap((path) => {
      const file = read(path);
      return file ? [file] : [];
    });

  const used = new Set<number>();
  for (const violation of row.find(scoped, { paths, read })) {
    const key = violation.key ?? violation.file;
    const entry = row.allowlist.findIndex((candidate) => matchesGlob(key, candidate.key));
    if (entry >= 0) {
      used.add(entry);
    } else {
      findings.push(
        finding('violation', violation.file, violation.line, key, violation.detail, row.fix),
      );
    }
  }
  row.allowlist.forEach((entry, position) => {
    if (used.has(position)) return;
    findings.push(
      finding(
        'stale-allowlist',
        'guardRows.ts',
        1,
        entry.key,
        `stale allowlist entry "${entry.key}" (${entry.reason}) matches no violation`,
        `Delete the entry from the ${row.id} allowlist, or restore the violation it was written for.`,
      ),
    );
  });
  return findings;
}

/** Runs every row over a file map. Allowed violations are dropped, and an allowlist entry that dropped none is a finding. */
export function runGuard(rows: readonly GuardRow[], files: ReadonlyMap<string, string>): Finding[] {
  const prepared = new Map<string, SourceFile>();
  const read = (path: string): SourceFile | undefined => {
    const cached = prepared.get(path);
    if (cached) return cached;
    const raw = files.get(path);
    if (raw === undefined) return undefined;
    const file = prepareFile(path, raw);
    prepared.set(path, file);
    return file;
  };
  const paths = [...files.keys()].sort();
  return rows.flatMap((row) => runRow(row, paths, read));
}
