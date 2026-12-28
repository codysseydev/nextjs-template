import { posix } from 'node:path';
import type { Find, Violation } from './guardRunner';
import { classGroups, extractImports, lineOf, matchClose } from './guardSource';
import type { SourceFile } from './guardSource';
import { checkUtility, parseTheme } from './guardTailwind';

function violationAt(file: SourceFile, index: number, detail: string, key?: string): Violation {
  return key === undefined
    ? { file: file.path, line: lineOf(file.code, index), detail }
    : { file: file.path, line: lineOf(file.code, index), detail, key };
}

/** One violation per match of `pattern` in the comment-free code (`code`) or the code with strings blanked (`blank`). */
export function findPattern(
  pattern: RegExp,
  text: 'code' | 'blank',
  detail: (match: RegExpExecArray) => string,
): Find {
  const global = pattern.flags.includes('g')
    ? pattern
    : new RegExp(pattern.source, `${pattern.flags}g`);
  return (files) =>
    files.flatMap((file) =>
      [...file[text].matchAll(global)].map((match) =>
        violationAt(file, match.index, detail(match)),
      ),
    );
}

function importsOf(file: SourceFile, accept: (specifier: string) => boolean) {
  return extractImports(file).filter((ref) => accept(ref.specifier));
}

// DATA-019
export const findLazyLoading: Find = (files) =>
  files.flatMap((file) => {
    const found = importsOf(file, (specifier) => specifier === 'next/dynamic').map((ref) =>
      violationAt(file, ref.index, 'imports next/dynamic'),
    );
    for (const match of file.blank.matchAll(/\bReact\s*\.\s*lazy\b/g)) {
      found.push(violationAt(file, match.index, 'uses React.lazy'));
    }
    for (const match of file.code.matchAll(
      /\bimport\s*(?:type\s+)?\{[^}]*\blazy\b[^}]*\}\s*from\s*['"]react['"]/g,
    )) {
      if (file.mask[match.index] !== 1) {
        found.push(violationAt(file, match.index, 'imports lazy from react'));
      }
    }
    return found;
  });

// DATA-039
export const findApiClientImports: Find = (files) =>
  files.flatMap((file) =>
    importsOf(file, (specifier) => /(?:^|\/)apiClient(?:\.[cm]?[jt]sx?)?$/.test(specifier)).map(
      (ref) =>
        violationAt(
          file,
          ref.index,
          `imports apiClient ("${ref.specifier}") outside a *.service file`,
        ),
    ),
  );

// DATA-044
const IMPORT_SPECIFIER_BEFORE = /(?:\bfrom|\bimport\s*\(?|\brequire\s*\()\s*$/;
export const findApiLiterals: Find = (files) =>
  files.flatMap((file) =>
    file.spans.flatMap((span) => {
      const value = file.code.slice(span.start, span.end);
      if (!value.includes('/api/')) return [];
      const before = file.code.slice(Math.max(0, span.start - 24), span.start - 1);
      if (IMPORT_SPECIFIER_BEFORE.test(before)) return [];
      return [violationAt(file, span.start, 'writes an /api/ literal')];
    }),
  );

// DATA-064
export const findNextHeadersImports: Find = (files) =>
  files.flatMap((file) =>
    importsOf(file, (specifier) => /^next\/headers(?:\.js)?$/.test(specifier)).map((ref) =>
      violationAt(file, ref.index, 'imports next/headers'),
    ),
  );

// DATA-065: every file in scope is a violation, the scope globs name the forbidden files.
export const findEveryFile: Find = (files) =>
  files.map((file) => ({ file: file.path, line: 1, detail: 'is a loading.tsx file under app/' }));

// DATA-059
export const findUnpinnedLocaleCalls: Find = (files) =>
  files.flatMap((file) => {
    const found: Violation[] = [];
    for (const match of file.blank.matchAll(/\.\s*toLocale(?:Date|Time)?String\s*\(/g)) {
      const open = match.index + match[0].length - 1;
      const close = matchClose(file.blank, open);
      const args = file.code.slice(open, close < 0 ? file.code.length : close + 1);
      if (!/\btimeZone\b/.test(args)) {
        found.push(
          violationAt(
            file,
            match.index,
            `calls ${match[0].replace(/[.\s(]/g, '')} without timeZone`,
          ),
        );
      }
    }
    return found;
  });

// STRUCT-013
export const findMissingServerOnly: Find = (files) =>
  files.flatMap((file) =>
    /^\s*import\s+(['"])server-only\1\s*;?/.test(file.code)
      ? []
      : [{ file: file.path, line: 1, detail: "does not start with import 'server-only'" }],
  );

// STRUCT-014
const SHARED_LAYERS = ['lib', 'providers', 'constants', 'types'];

function resolveImport(from: string, specifier: string): string | undefined {
  if (specifier.startsWith('@/')) return `src/${specifier.slice(2)}`;
  if (specifier.startsWith('.')) return posix.normalize(posix.join(posix.dirname(from), specifier));
  return undefined;
}

function featureOf(path: string): string | undefined {
  return /^src\/features\/([^/]+)\//.exec(path)?.[1];
}

function sharedLayerOf(path: string): string | undefined {
  return SHARED_LAYERS.find((layer) => path.startsWith(`src/${layer}/`));
}

export const findBoundaryBreaks: Find = (files) =>
  files.flatMap((file) => {
    const found: Violation[] = [];
    const ownFeature = featureOf(file.path);
    const ownLayer = sharedLayerOf(file.path);
    for (const ref of extractImports(file)) {
      const target = resolveImport(file.path, ref.specifier);
      if (target === undefined) continue;
      const targetFeature = featureOf(target);
      if (target.startsWith('app/')) {
        found.push(violationAt(file, ref.index, `imports app/ ("${ref.specifier}") from src/`));
      } else if (ownLayer !== undefined && target.startsWith('src/features/')) {
        found.push(
          violationAt(file, ref.index, `src/${ownLayer} imports a feature ("${ref.specifier}")`),
        );
      } else if (
        ownFeature !== undefined &&
        targetFeature !== undefined &&
        targetFeature !== ownFeature &&
        targetFeature !== 'global-ui'
      ) {
        found.push(
          violationAt(
            file,
            ref.index,
            `feature ${ownFeature} imports feature ${targetFeature} ("${ref.specifier}")`,
            `${ownFeature} -> ${targetFeature}`,
          ),
        );
      }
    }
    return found;
  });

// STRUCT-027
const DECLARATION =
  /\b(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(const\s+enum|enum|const|let|var|function|class|type|interface)\b/g;
const BARE_EXPORT = /\bexport\s+(?:default\b|\{|\*)/g;
const ALLOWED_DECLARATIONS: Readonly<Record<string, readonly string[]>> = {
  enums: ['enum', 'const enum'],
  types: ['type', 'interface'],
};

function atStatementStart(text: string, index: number): boolean {
  let at = index - 1;
  while (at >= 0 && (text.charAt(at) === ' ' || text.charAt(at) === '\t')) at -= 1;
  return at < 0 || text.charAt(at) === '\n' || text.charAt(at) === ';' || text.charAt(at) === '}';
}

function depthMap(text: string): Int32Array {
  const depths = new Int32Array(text.length);
  let depth = 0;
  for (let at = 0; at < text.length; at += 1) {
    const char = text.charAt(at);
    if (char === '}') depth -= 1;
    depths[at] = depth;
    if (char === '{') depth += 1;
  }
  return depths;
}

export const findRuntimeValuesInTypeFiles: Find = (files) =>
  files.flatMap((file) => {
    const family = file.path.endsWith('.enums.ts') ? 'enums' : 'types';
    const allowed = ALLOWED_DECLARATIONS[family] ?? [];
    const depths = depthMap(file.blank);
    const seen = new Set<number>();
    const found: Violation[] = [];
    for (const match of file.blank.matchAll(DECLARATION)) {
      const kind = match[1]?.replace(/\s+/g, ' ');
      if (
        kind === undefined ||
        depths[match.index] !== 0 ||
        !atStatementStart(file.blank, match.index) ||
        allowed.includes(kind)
      ) {
        continue;
      }
      seen.add(match.index);
      found.push(
        violationAt(file, match.index, `holds a ${kind} declaration in a *.${family}.ts file`),
      );
    }
    for (const match of file.blank.matchAll(BARE_EXPORT)) {
      if (
        depths[match.index] === 0 &&
        atStatementStart(file.blank, match.index) &&
        !seen.has(match.index)
      ) {
        found.push(
          violationAt(
            file,
            match.index,
            `has a re-export or default export in a *.${family}.ts file`,
          ),
        );
      }
    }
    return found;
  });

// TYPES-029
const WAIT_CALL =
  /\b(?:waitFor|waitForElementToBeRemoved|find(?:All)?By[A-Za-z]+|expect\s*\.\s*poll)\s*\(/g;
export const findTimeoutOptions: Find = (files) =>
  files.flatMap((file) => {
    const found: Violation[] = [];
    for (const match of file.blank.matchAll(WAIT_CALL)) {
      const open = match.index + match[0].length - 1;
      const close = matchClose(file.blank, open);
      const args = file.blank.slice(open, close < 0 ? file.blank.length : close + 1);
      if (/[{,]\s*timeout\s*[:,}]/.test(args)) {
        found.push(
          violationAt(
            file,
            match.index,
            `passes a timeout option to ${match[0].replace(/\s*\($/, '')}`,
          ),
        );
      }
    }
    return found;
  });

// TYPES-015
const NEVER_CHECK = /:\s*never\b|\bsatisfies\s+never\b|\bexhaustiveFallback\s*\(/;
export const findNonExhaustiveSwitches: Find = (files) =>
  files.flatMap((file) => {
    const found: Violation[] = [];
    for (const match of file.blank.matchAll(/\bswitch\s*\(/g)) {
      const paren = match.index + match[0].length - 1;
      const parenClose = matchClose(file.blank, paren);
      const brace = parenClose < 0 ? -1 : file.blank.indexOf('{', parenClose);
      const braceClose = brace < 0 ? -1 : matchClose(file.blank, brace);
      if (braceClose < 0) continue;
      const body = file.blank.slice(brace + 1, braceClose);
      const depths = new Int32Array(body.length);
      let depth = 0;
      for (let at = 0; at < body.length; at += 1) {
        const char = body.charAt(at);
        if (char === '{' || char === '(' || char === '[') depth += 1;
        else if (char === '}' || char === ')' || char === ']') depth -= 1;
        depths[at] = depth;
      }
      let lastClause: { word: string; at: number } | undefined;
      for (const clause of body.matchAll(/\b(case|default)\b(?=[^;{}]*?:)/g)) {
        if (depths[clause.index] === 0) {
          lastClause = { word: clause[1] ?? '', at: clause.index };
        }
      }
      const exhaustive =
        lastClause?.word === 'default' && NEVER_CHECK.test(body.slice(lastClause.at));
      if (!exhaustive) {
        found.push(
          violationAt(file, match.index, 'has a switch that does not end in a never check'),
        );
      }
    }
    return found;
  });

// UI-022
const BARE_OUTLINE_REMOVAL = /^!?outline-(?:none|0)$/;
const FOCUS_VARIANT = /(?:^|:)focus(?:-visible|-within)?:/;
const SHARED_FOCUS_RING = /\bFOCUS_RING_CLASSES\b/;
export const findBareOutlineRemoval: Find = (files) =>
  files.flatMap((file) =>
    classGroups(file).flatMap((group) => {
      const bare = group.tokens.find((token) => BARE_OUTLINE_REMOVAL.test(token.value));
      if (bare === undefined) return [];
      const hasFocusStyle =
        group.tokens.some((token) => FOCUS_VARIANT.test(token.value)) ||
        SHARED_FOCUS_RING.test(group.text);
      return hasFocusStyle
        ? []
        : [
            violationAt(
              file,
              bare.index,
              `removes the outline with "${bare.value}" and sets no focus style`,
            ),
          ];
    }),
  );

// UI-005
export const findUnknownUtilities: Find = (files, context) => {
  const css = context.read('app/globals.css');
  const theme = parseTheme(css?.raw ?? '');
  return files.flatMap((file) =>
    classGroups(file).flatMap((group) =>
      group.tokens.flatMap((token) => {
        const reason = checkUtility(token.value, theme);
        return reason === undefined ? [] : [violationAt(file, token.index, reason)];
      }),
    ),
  );
};

// UI-015
const ROOT_LAYOUT = 'app/layout.tsx';
export const findMainLandmarks: Find = (files) => {
  const found: Violation[] = [];
  let inLayout = 0;
  for (const file of files) {
    const hits: number[] = [];
    for (const match of file.blank.matchAll(/<main\b/g)) hits.push(match.index);
    for (const match of file.code.matchAll(/\brole\s*=\s*["']main["']/g)) {
      if (file.mask[match.index] !== 1) hits.push(match.index);
    }
    if (file.path === ROOT_LAYOUT) {
      inLayout = hits.length;
      continue;
    }
    for (const hit of hits) {
      found.push(violationAt(file, hit, `has its own <main>, only ${ROOT_LAYOUT} may`));
    }
  }
  if (inLayout !== 1) {
    found.push({
      file: ROOT_LAYOUT,
      line: 1,
      detail: `has ${inLayout} <main> elements, it must have exactly one`,
    });
  }
  return found;
};

// DATA-042
const ENV_READ = /\bprocess\s*\.\s*env\b(?:\s*\.\s*([A-Za-z_$][\w$]*))?/g;
const ENV_MODULE = 'src/lib/env.ts';
export const findEnvReads: Find = (files) =>
  files.flatMap((file) => {
    const found: Violation[] = [];
    for (const match of file.blank.matchAll(ENV_READ)) {
      const name = match[1];
      if (name === 'NODE_ENV') continue;
      if (file.path === ENV_MODULE) {
        if (name === undefined) {
          found.push(violationAt(file, match.index, 'looks up process.env without a literal name'));
        }
      } else {
        found.push(
          violationAt(
            file,
            match.index,
            `reads process.env${name === undefined ? '' : `.${name}`} outside ${ENV_MODULE}`,
          ),
        );
      }
    }
    return found;
  });

// ACCESS-011 and ACCESS-014: string assertions on the enforced Content-Security-Policy of next.config.ts.
export const findWeakCsp: Find = (files) =>
  files.flatMap((file) => {
    const literals = file.spans.map((span) => ({
      value: file.code.slice(span.start, span.end),
      at: span.start,
    }));
    const directives = (name: string) =>
      literals.filter(({ value }) => value === name || value.startsWith(`${name} `));
    const found: Violation[] = [];
    const problem = (index: number, detail: string): void => {
      found.push(violationAt(file, index, detail));
    };

    if (!literals.some(({ value }) => value === 'Content-Security-Policy')) {
      problem(0, "sets no enforced 'Content-Security-Policy' header");
    }
    for (const name of ['default-src', 'script-src']) {
      const present = directives(name);
      if (present.length === 0) problem(0, `has no ${name} directive`);
      for (const { value, at } of present) {
        if (value.includes("'unsafe-eval'")) problem(at, `${name} contains 'unsafe-eval'`);
      }
    }
    const images = directives('img-src');
    if (images.length === 0) problem(0, 'has no img-src directive');
    for (const { value, at } of images) {
      const sources = value.split(/\s+/);
      if (!sources.includes('https:')) problem(at, 'img-src does not allow https:');
      if (sources.some((source) => source.startsWith('http:'))) problem(at, 'img-src allows http:');
    }
    if (directives('upgrade-insecure-requests').length === 0) {
      problem(0, 'does not set upgrade-insecure-requests');
    }
    return found;
  });

// CF-019: HSTS is set at the edge, so next.config.ts sets no Strict-Transport-Security header.
export const findHstsHeader: Find = (files) =>
  files.flatMap((file) =>
    file.spans
      .filter(
        (span) =>
          file.code.slice(span.start, span.end).toLowerCase() === 'strict-transport-security',
      )
      .map((span) => violationAt(file, span.start, 'sets a Strict-Transport-Security header')),
  );

// DATA-072 and DATA-073 read only files that import react-hook-form.
const importsFormLibrary = (file: SourceFile): boolean =>
  extractImports(file).some((ref) => ref.specifier === 'react-hook-form');

// True when the call argument that starts at `start` is a function: `(...) =>`, `async (...) =>`, `x =>` or `function`.
function startsWithFunction(text: string, start: number): boolean {
  const rest = text.slice(start);
  if (/^(?:async\s+)?function\b/.test(rest)) return true;
  if (/^(?:async\s+)?[A-Za-z_$][\w$]*\s*=>/.test(rest)) return true;
  const open = rest.search(/\(/);
  const prefix = /^(?:async\s+)?\(/.exec(rest);
  if (prefix === null || open < 0) return false;
  const close = matchClose(text, start + prefix[0].length - 1);
  return close >= 0 && /^\s*(?::[^=]*)?=>/.test(text.slice(close + 1));
}

// DATA-072: `watch(...)` whose first argument is not a function (the subscription form is allowed).
export const findWatchInRender: Find = (files) =>
  files.filter(importsFormLibrary).flatMap((file) => {
    const found: Violation[] = [];
    for (const match of file.blank.matchAll(/(?<![\w$])(?:[\w$]+\s*\.\s*)?watch\s*\(/g)) {
      let at = match.index + match[0].length;
      while (/\s/.test(file.blank.charAt(at))) at += 1;
      if (!startsWithFunction(file.blank, at)) {
        found.push(violationAt(file, match.index, 'reads a form field with watch()'));
      }
    }
    return found;
  });

const RESET_OPTIONS = /\b(?:keepFieldsRef|keepValues|keepDirtyValues)\s*:\s*true\b/;

// DATA-073: a `reset` taken from a `use...Form...()` call carries keepFieldsRef, keepValues or keepDirtyValues.
export const findResetWithoutKeepFieldsRef: Find = (files) =>
  files.filter(importsFormLibrary).flatMap((file) => {
    const text = file.blank;
    const bare = new Set<string>();
    const forms = new Set<string>();
    for (const match of text.matchAll(/\{([^{}]*)\}\s*=\s*use\w*Form\w*\s*(?:<[^()]*>)?\s*\(/g)) {
      for (const part of (match[1] ?? '').split(',')) {
        const alias = /^\s*reset\s*(?::\s*([A-Za-z_$][\w$]*))?\s*(?:=.*)?$/.exec(part);
        if (alias !== null) bare.add(alias[1] ?? 'reset');
      }
    }
    for (const match of text.matchAll(
      /(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*use\w*Form\w*\s*(?:<[^()]*>)?\s*\(/g,
    )) {
      if (match[1] !== undefined) forms.add(match[1]);
    }
    for (const name of forms) {
      for (const match of text.matchAll(new RegExp(`\\{([^{}]*)\\}\\s*=\\s*${name}\\s*;`, 'g'))) {
        for (const part of (match[1] ?? '').split(',')) {
          const alias = /^\s*reset\s*(?::\s*([A-Za-z_$][\w$]*))?\s*$/.exec(part);
          if (alias !== null) bare.add(alias[1] ?? 'reset');
        }
      }
    }
    const names = [
      ...[...bare].map((name) => `(?<![\\w$.])${name}`),
      ...[...forms].map((name) => `(?<![\\w$.])${name}\\s*\\.\\s*reset`),
    ];
    if (names.length === 0) return [];
    const found: Violation[] = [];
    for (const match of text.matchAll(new RegExp(`(?:${names.join('|')})\\s*\\(`, 'g'))) {
      const open = match.index + match[0].length - 1;
      const close = matchClose(text, open);
      const args = close < 0 ? '' : text.slice(open, close + 1);
      if (!RESET_OPTIONS.test(args)) {
        found.push(violationAt(file, match.index, 'calls reset without keepFieldsRef: true'));
      }
    }
    return found;
  });
