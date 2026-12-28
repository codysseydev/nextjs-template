// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';
import {
  classGroups,
  extractImports,
  globToRegExp,
  lexSource,
  lineOf,
  matchClose,
  matchesGlob,
  prepareFile,
  stripComments,
  stripStrings,
} from './guardSource';
import { checkUtility, parseTheme } from './guardTailwind';

describe('stripComments', () => {
  it('blanks line and block comments and keeps length and line breaks', () => {
    const source = 'const a = 1; // note\n/* block\nspans */ const b = 2;\n';
    const result = stripComments(source);
    expect(result).toHaveLength(source.length);
    expect(result.split('\n')).toHaveLength(source.split('\n').length);
    expect(result).not.toContain('note');
    expect(result).not.toContain('block');
    expect(result).toContain('const a = 1;');
    expect(result).toContain('const b = 2;');
  });

  it('keeps comment markers inside strings and template text', () => {
    const source =
      'const a = \'http://x.dev\'; const b = "/* no */"; const c = `// no ${1} /* no */`;';
    expect(stripComments(source)).toBe(source);
  });

  it('strips a comment inside a template expression', () => {
    const result = stripComments('const a = `x ${/* gone */ 1} y`;');
    expect(result).not.toContain('gone');
    expect(result).toContain('x ${');
  });

  it('does not open a string on a quote inside a regex literal', () => {
    const result = stripComments('const re = /[\'"]/; // trailing');
    expect(result).toContain('/[\'"]/');
    expect(result).not.toContain('trailing');
  });

  it('treats an apostrophe in JSX text as plain text', () => {
    const result = stripComments("<p>Don't stop</p>; // gone\nconst b = 1;");
    expect(result).not.toContain('gone');
    expect(result).toContain('const b = 1;');
  });

  it('does not treat a URL in JSX text as a comment', () => {
    expect(stripComments('<a>see https://example.dev/x</a>')).toContain('https://example.dev/x');
  });

  it('does not read a closing JSX tag as a regex', () => {
    const source = "<p>a</p>; const s = 'kept'; // gone";
    expect(stripComments(source)).toContain("'kept'");
  });
});

describe('stripStrings', () => {
  it('blanks string, template and regex contents but keeps the quotes and the code', () => {
    const source = 'call(\'secret\', "two", `three ${four}`, /five/);';
    const result = stripStrings(source);
    expect(result).toHaveLength(source.length);
    expect(result).not.toMatch(/secret|two|three|five/);
    expect(result).toContain('${four}');
    expect(result).toContain("call('      '");
  });

  it('also blanks comments', () => {
    expect(stripStrings("a; // 'x'\n")).not.toContain('x');
  });
});

describe('lexSource', () => {
  it('records one span per template text part and masks string content', () => {
    const lexed = lexSource('const a = `one ${b} two`;');
    expect(lexed.spans.map((span) => span.quote)).toEqual(['`', '`']);
    expect(lexed.mask[lexed.spans[0]?.start ?? 0]).toBe(1);
    expect(lexed.mask[0]).toBe(0);
  });

  it('handles escaped quotes', () => {
    const lexed = lexSource("const a = 'it\\'s'; // gone");
    expect(lexed.code).not.toContain('gone');
    expect(lexed.spans).toHaveLength(1);
  });
});

describe('helpers', () => {
  it('computes line numbers', () => {
    expect(lineOf('a\nb\nc', 0)).toBe(1);
    expect(lineOf('a\nb\nc', 4)).toBe(3);
  });

  it('matches closing brackets and skips masked ones', () => {
    const text = 'f(a, (b), ")")';
    const lexed = lexSource(text);
    expect(matchClose(text, 1)).toBe(11);
    expect(matchClose(text, 1, lexed.mask)).toBe(13);
    expect(matchClose('abc', 0)).toBe(-1);
  });

  it('matches globs', () => {
    expect(matchesGlob('src/a/b.ts', 'src/**/*.ts')).toBe(true);
    expect(matchesGlob('src/b.ts', 'src/**/*.ts')).toBe(true);
    expect(matchesGlob('src/a/b.tsx', 'src/**/*.{ts,tsx}')).toBe(true);
    expect(matchesGlob('src/a/b.js', 'src/**/*.{ts,tsx}')).toBe(false);
    expect(matchesGlob('app/x/tests/y.ts', '**/tests/**')).toBe(true);
    expect(matchesGlob('tests/y.ts', '**/tests/**')).toBe(true);
    expect(matchesGlob('src/x.test.ts', '**/*.test.{ts,tsx}')).toBe(true);
    expect(matchesGlob('src/a/b.ts', 'src/*.ts')).toBe(false);
    expect(matchesGlob('a -> b', 'a -> b')).toBe(true);
    expect(globToRegExp('a?c').test('abc')).toBe(true);
  });

  it('extracts imports of every form and ignores strings that only look like imports', () => {
    const file = prepareFile(
      'src/x.ts',
      [
        "import a from 'one';",
        "import { b } from 'two';",
        "import 'three';",
        "export * from 'four';",
        "const c = await import('five');",
        "const d = require('six');",
        "// import e from 'ignored';",
        'const f = "import g from \'text\'";',
        "export const h = 'not an import';",
      ].join('\n'),
    );
    expect(extractImports(file).map((ref) => ref.specifier)).toEqual([
      'one',
      'two',
      'three',
      'four',
      'five',
      'six',
    ]);
  });

  it('groups class lists and folds nested regions', () => {
    const file = prepareFile(
      'src/x.tsx',
      [
        'export const A = () => <p className="a b" />;',
        "export const B = () => <p className={cn('c', on && 'd')} />;",
        "export const E_CLASSES = 'e f';",
        'export const G = (s: string) => <p className={`h-${s} i`} />;',
      ].join('\n'),
    );
    const groups = classGroups(file).map((group) => group.tokens.map((token) => token.value));
    expect(groups).toEqual([['a', 'b'], ['c', 'd'], ['e', 'f'], ['i']]);
  });
});

describe('tailwind utility check', () => {
  const theme = parseTheme(
    '@theme {\n  --color-background: #fff;\n  --color-primary-500: #123;\n  --text-lead: 1rem;\n  --text-lead--line-height: 1;\n}\n/* @theme { --color-ghost: red; } */',
  );

  it('reads color and text tokens from @theme and skips comments and sub-properties', () => {
    expect([...theme.colors].sort()).toEqual(['background', 'primary-500']);
    expect([...theme.textSizes]).toEqual(['lead']);
  });

  it.each([
    'text-md',
    'bg-brand',
    'text-white',
    'border-gray-200',
    'md:hover:ring-brand',
    'text-lead2',
    'fill-red-500',
  ])('reports %s', (token) => {
    expect(checkUtility(token, theme)).toBeDefined();
  });

  it.each([
    'text-lead',
    'text-sm',
    'text-base',
    'text-foo/50'.replace('foo', 'background'),
    'bg-primary-500',
    'bg-transparent',
    'border',
    'border-t-2',
    'border-background',
    'text-center',
    'text-balance',
    'bg-[#fff]',
    'text-[length:var(--x)]',
    'data-[open]:bg-background',
    'px-2',
    'flex',
    'ring-offset-2',
    'outline-none',
    'bg-linear-to-r',
    'text-sm/6',
  ])('accepts %s', (token) => {
    expect(checkUtility(token, theme)).toBeUndefined();
  });
});
