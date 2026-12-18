import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';

/** The content range of one string literal, quotes excluded. A template literal yields one span per text part. */
export interface StringSpan {
  readonly start: number;
  readonly end: number;
  readonly quote: "'" | '"' | '`';
}

export interface LexedSource {
  /** The source with comments blanked. Strings are kept. Length and line breaks are unchanged. */
  readonly code: string;
  /** The source with comments, string contents and regex literal contents blanked. */
  readonly blank: string;
  readonly spans: readonly StringSpan[];
  /** 1 at every index inside a string or regex literal, 0 elsewhere. */
  readonly mask: Uint8Array;
}

export interface SourceFile extends LexedSource {
  readonly path: string;
  readonly raw: string;
}

interface Range {
  readonly start: number;
  readonly end: number;
}

// A `/` after one of these starts a regex literal. `<` is left out on purpose: `</div>` is JSX, not a regex.
const REGEX_PRECEDING_CHARS = '(,=:[!&|?{};+-*%~^';
const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'typeof',
  'case',
  'in',
  'of',
  'delete',
  'void',
  'throw',
  'new',
  'else',
  'do',
  'yield',
  'await',
]);

/**
 * Single pass over TypeScript or JavaScript source. It knows line and block comments, quoted strings,
 * template literals (with nested `${}` code) and regex literals, so a `//` inside a string is not a comment
 * and a quote inside a regex does not open a string. A quote with no closing quote on its line is JSX text
 * (`Don't`), so it is treated as a plain character.
 */
export function lexSource(source: string): LexedSource {
  const length = source.length;
  const chars = source.split('');
  const spans: StringSpan[] = [];
  const regexRanges: Range[] = [];
  let index = 0;

  const blankRange = (start: number, end: number): void => {
    for (let at = start; at < end; at += 1) {
      if (chars[at] !== '\n' && chars[at] !== '\r') chars[at] = ' ';
    }
  };

  const closingQuote = (quote: string, from: number): number => {
    for (let at = from; at < length; at += 1) {
      const char = source.charAt(at);
      if (char === '\\') {
        at += 1;
      } else if (char === quote) {
        return at;
      } else if (char === '\n') {
        return -1;
      }
    }
    return -1;
  };

  const regexAllowedAt = (at: number): boolean => {
    let back = at - 1;
    while (back >= 0 && /\s/.test(source.charAt(back))) back -= 1;
    if (back < 0) return true;
    const previous = source.charAt(back);
    if (REGEX_PRECEDING_CHARS.includes(previous)) return true;
    if (previous === '>') return source.charAt(back - 1) === '=';
    if (/[A-Za-z_$]/.test(previous)) {
      let wordStart = back;
      while (wordStart > 0 && /[\w$]/.test(source.charAt(wordStart - 1))) wordStart -= 1;
      return REGEX_PRECEDING_KEYWORDS.has(source.slice(wordStart, back + 1));
    }
    return false;
  };

  // `index` is at the opening `/`. On success it moves past the flags and the range is recorded.
  const scanRegex = (): boolean => {
    let at = index + 1;
    let inClass = false;
    while (at < length) {
      const char = source.charAt(at);
      if (char === '\n') return false;
      if (char === '\\') {
        at += 2;
        continue;
      }
      if (char === '[') {
        inClass = true;
      } else if (char === ']') {
        inClass = false;
      } else if (char === '/' && !inClass) {
        regexRanges.push({ start: index + 1, end: at });
        at += 1;
        while (/[a-z]/.test(source.charAt(at))) at += 1;
        index = at;
        return true;
      }
      at += 1;
    }
    return false;
  };

  // `index` is at the opening backtick.
  const scanTemplate = (): void => {
    index += 1;
    let textStart = index;
    while (index < length) {
      const char = source.charAt(index);
      if (char === '\\') {
        index += 2;
      } else if (char === '`') {
        spans.push({ start: textStart, end: index, quote: '`' });
        index += 1;
        return;
      } else if (char === '$' && source.charAt(index + 1) === '{') {
        spans.push({ start: textStart, end: index, quote: '`' });
        index += 2;
        scanCode(true);
        index += 1;
        textStart = index;
      } else {
        index += 1;
      }
    }
    spans.push({ start: textStart, end: length, quote: '`' });
  };

  // With `untilClose`, it returns with `index` on the `}` that ends a template expression.
  function scanCode(untilClose: boolean): void {
    let depth = 0;
    while (index < length) {
      const char = source.charAt(index);
      const next = source.charAt(index + 1);
      if (char === '/' && next === '/' && source.charAt(index - 1) !== ':') {
        const lineEnd = source.indexOf('\n', index);
        const stop = lineEnd < 0 ? length : lineEnd;
        blankRange(index, stop);
        index = stop;
      } else if (char === '/' && next === '*') {
        const close = source.indexOf('*/', index + 2);
        const stop = close < 0 ? length : close + 2;
        blankRange(index, stop);
        index = stop;
      } else if (char === "'" || char === '"') {
        const close = closingQuote(char, index + 1);
        if (close < 0) {
          index += 1;
        } else {
          spans.push({ start: index + 1, end: close, quote: char });
          index = close + 1;
        }
      } else if (char === '`') {
        scanTemplate();
      } else if (char === '/' && next !== '/' && regexAllowedAt(index) && scanRegex()) {
        // The regex range is recorded and `index` moved past the literal.
      } else {
        if (char === '{') {
          depth += 1;
        } else if (char === '}') {
          if (depth === 0 && untilClose) return;
          depth -= 1;
        }
        index += 1;
      }
    }
  }

  scanCode(false);

  const code = chars.join('');
  const blankChars = code.split('');
  const mask = new Uint8Array(length);
  const hide = (start: number, end: number): void => {
    for (let at = start; at < end; at += 1) {
      mask[at] = 1;
      if (blankChars[at] !== '\n' && blankChars[at] !== '\r') blankChars[at] = ' ';
    }
  };
  for (const span of spans) hide(span.start, span.end);
  for (const range of regexRanges) hide(range.start, range.end);
  return { code, blank: blankChars.join(''), spans, mask };
}

/** Blanks line and block comments. Positions, length and line breaks stay unchanged. */
export function stripComments(source: string): string {
  return lexSource(source).code;
}

/** Blanks comments and the contents of strings, template text and regex literals. Positions stay unchanged. */
export function stripStrings(source: string): string {
  return lexSource(source).blank;
}

const CODE_FILE = /\.[cm]?[jt]sx?$/;

export function prepareFile(path: string, raw: string): SourceFile {
  if (!CODE_FILE.test(path)) {
    return { path, raw, code: raw, blank: raw, spans: [], mask: new Uint8Array(raw.length) };
  }
  return { path, raw, ...lexSource(raw) };
}

export function lineOf(text: string, index: number): number {
  let line = 1;
  for (let at = 0; at < index; at += 1) {
    if (text.charCodeAt(at) === 10) line += 1;
  }
  return line;
}

const CLOSERS: Readonly<Record<string, string>> = { '(': ')', '{': '}', '[': ']' };

/** The index of the bracket that closes the one at `openIndex`, or -1. Masked indexes are skipped. */
export function matchClose(text: string, openIndex: number, mask?: Uint8Array): number {
  const open = text.charAt(openIndex);
  const close = CLOSERS[open];
  if (close === undefined) return -1;
  let depth = 0;
  for (let at = openIndex; at < text.length; at += 1) {
    if (mask?.[at] === 1) continue;
    const char = text.charAt(at);
    if (char === open) {
      depth += 1;
    } else if (char === close) {
      depth -= 1;
      if (depth === 0) return at;
    }
  }
  return -1;
}

const globCache = new Map<string, RegExp>();

/** Supports `**`, `*`, `?` and one level of `{a,b}`. A glob without those matches its own text. */
export function globToRegExp(glob: string): RegExp {
  const cached = globCache.get(glob);
  if (cached) return cached;
  let source = '';
  let inBrace = false;
  let at = 0;
  while (at < glob.length) {
    const char = glob.charAt(at);
    if (char === '*' && glob.charAt(at + 1) === '*') {
      if (glob.charAt(at + 2) === '/') {
        source += '(?:.*/)?';
        at += 3;
      } else {
        source += '.*';
        at += 2;
      }
    } else if (char === '*') {
      source += '[^/]*';
      at += 1;
    } else if (char === '?') {
      source += '[^/]';
      at += 1;
    } else if (char === '{') {
      inBrace = true;
      source += '(?:';
      at += 1;
    } else if (char === '}' && inBrace) {
      inBrace = false;
      source += ')';
      at += 1;
    } else if (char === ',' && inBrace) {
      source += '|';
      at += 1;
    } else {
      source += char.replace(/[.+^$()|[\]\\{}]/g, '\\$&');
      at += 1;
    }
  }
  const pattern = new RegExp(`^${source}$`);
  globCache.set(glob, pattern);
  return pattern;
}

export function matchesGlob(path: string, glob: string): boolean {
  return globToRegExp(glob).test(path);
}

export interface ImportRef {
  readonly specifier: string;
  readonly index: number;
}

const STATIC_IMPORT = /\b(?:import|export)\b(?:[^'";`]*?\bfrom\b)?\s*(['"])([^'"\n]+)\1/g;
const CALL_IMPORT = /\b(?:import|require)\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g;

/** Static imports, re-exports, side-effect imports, `import()` and `require()`, in source order. */
export function extractImports(file: SourceFile): ImportRef[] {
  const refs: ImportRef[] = [];
  for (const pattern of [STATIC_IMPORT, CALL_IMPORT]) {
    for (const match of file.code.matchAll(pattern)) {
      const specifier = match[2];
      if (specifier === undefined || file.mask[match.index] === 1) continue;
      refs.push({ specifier, index: match.index });
    }
  }
  return refs.sort((a, b) => a.index - b.index);
}

export interface ClassToken {
  readonly value: string;
  readonly index: number;
}

export interface ClassGroup {
  readonly start: number;
  readonly end: number;
  readonly tokens: readonly ClassToken[];
  /** The code of the whole region, so a caller can look for an identifier such as `FOCUS_RING_CLASSES`. */
  readonly text: string;
}

const CLASS_ATTRIBUTE = /\b[A-Za-z]*[cC]lassName\s*=\s*(?=["'{])/g;
const CLASS_CALL = /\b(?:cn|clsx|cva|twMerge|tv|classNames|cx)\s*\(/g;
const CLASS_CONSTANT =
  /\b[A-Za-z_$][\w$]*(?:CLASSES|Classes|CLASS_NAME|ClassName)\s*(?::[^=\n]+)?=(?![=>])\s*/g;

function statementEnd(file: SourceFile, from: number): number {
  let depth = 0;
  for (let at = from; at < file.code.length; at += 1) {
    if (file.mask[at] === 1) continue;
    const char = file.code.charAt(at);
    if (char === '(' || char === '[' || char === '{') depth += 1;
    else if (char === ')' || char === ']' || char === '}') depth -= 1;
    else if (char === ';' && depth <= 0) return at;
  }
  return file.code.length;
}

function classRegions(file: SourceFile): Range[] {
  const regions: Range[] = [];
  for (const match of file.code.matchAll(CLASS_ATTRIBUTE)) {
    if (file.mask[match.index] === 1) continue;
    const valueStart = match.index + match[0].length;
    if (file.code.charAt(valueStart) === '{') {
      const close = matchClose(file.code, valueStart, file.mask);
      if (close >= 0) regions.push({ start: valueStart, end: close + 1 });
    } else {
      const span = file.spans.find((candidate) => candidate.start === valueStart + 1);
      if (span) regions.push({ start: valueStart, end: span.end + 1 });
    }
  }
  for (const match of file.code.matchAll(CLASS_CALL)) {
    if (file.mask[match.index] === 1) continue;
    const open = match.index + match[0].length - 1;
    const close = matchClose(file.code, open, file.mask);
    if (close >= 0) regions.push({ start: match.index, end: close + 1 });
  }
  for (const match of file.code.matchAll(CLASS_CONSTANT)) {
    if (file.mask[match.index] === 1) continue;
    const start = match.index + match[0].length;
    regions.push({ start, end: statementEnd(file, start) });
  }
  regions.sort((a, b) => a.start - b.start || b.end - a.end);
  const outermost: Range[] = [];
  for (const region of regions) {
    const last = outermost.at(-1);
    if (last === undefined || region.start >= last.end) outermost.push(region);
  }
  return outermost;
}

/**
 * The class lists of a file: every `className=` value, every argument list of `cn`, `clsx`, `cva`, `twMerge`,
 * `tv`, `classNames` and `cx`, and every constant named `*CLASSES`, `*Classes` or `*ClassName`. Nested regions
 * fold into the outermost one, so a `cn()` inside `className={}` is one group. A word cut by a template
 * expression (`text-${size}`) is not a token.
 */
export function classGroups(file: SourceFile): ClassGroup[] {
  return classRegions(file).map((region) => {
    const tokens: ClassToken[] = [];
    for (const span of file.spans) {
      if (span.start < region.start || span.end > region.end) continue;
      const cutBefore = span.quote === '`' && file.code.charAt(span.start - 1) === '}';
      const cutAfter = span.quote === '`' && file.code.charAt(span.end) === '$';
      for (const word of file.code.slice(span.start, span.end).matchAll(/\S+/g)) {
        const start = span.start + word.index;
        if (cutBefore && word.index === 0) continue;
        if (cutAfter && start + word[0].length === span.end) continue;
        tokens.push({ value: word[0], index: start });
      }
    }
    return {
      start: region.start,
      end: region.end,
      tokens,
      text: file.code.slice(region.start, region.end),
    };
  });
}

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.mts',
  '.cts',
  '.css',
  '.json',
  '.md',
  '.mdx',
]);
const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  '.next',
  '.open-next',
  '.wrangler',
  '.git',
  'storybook-static',
  'coverage',
  'playwright-report',
]);

/**
 * Reads the files the guard scans, with node:fs only: everything under `app/`, `src/` and `tests/`, plus
 * `next.config.ts`. Keys are POSIX paths relative to the project root. A file that is not text has an empty
 * value, so a path rule still sees it.
 */
export function readProjectFiles(root: string): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (directory: string): void => {
    const entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const absolute = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRECTORIES.has(entry.name)) walk(absolute);
      } else if (entry.isFile()) {
        const path = relative(root, absolute).split(sep).join('/');
        files.set(
          path,
          TEXT_EXTENSIONS.has(extname(entry.name)) ? readFileSync(absolute, 'utf8') : '',
        );
      }
    }
  };
  for (const directory of ['app', 'src', 'tests']) {
    if (existsSync(join(root, directory))) walk(join(root, directory));
  }
  const config = join(root, 'next.config.ts');
  if (existsSync(config)) files.set('next.config.ts', readFileSync(config, 'utf8'));
  return files;
}
