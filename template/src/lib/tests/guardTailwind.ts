import { matchClose } from './guardSource';

export interface TailwindTheme {
  readonly colors: ReadonlySet<string>;
  readonly textSizes: ReadonlySet<string>;
}

/** Reads `--color-*` and `--text-*` tokens from every `@theme` block of a stylesheet. */
export function parseTheme(css: string): TailwindTheme {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
  const colors = new Set<string>();
  const textSizes = new Set<string>();
  for (const block of text.matchAll(/@theme\b[^{;]*\{/g)) {
    const open = block.index + block[0].length - 1;
    const close = matchClose(text, open);
    const body = text.slice(open + 1, close < 0 ? text.length : close);
    for (const declaration of body.matchAll(/--([a-z]+)-([A-Za-z0-9_.-]+)\s*:/g)) {
      const namespace = declaration[1];
      const name = declaration[2];
      if (name === undefined || name.includes('--')) continue;
      if (namespace === 'color') colors.add(name);
      if (namespace === 'text') textSizes.add(name);
    }
  }
  return { colors, textSizes };
}

const COLOR_KEYWORDS = new Set(['inherit', 'current', 'transparent']);
const TEXT_SIZES = new Set([
  'xs',
  'sm',
  'base',
  'lg',
  'xl',
  '2xl',
  '3xl',
  '4xl',
  '5xl',
  '6xl',
  '7xl',
  '8xl',
  '9xl',
]);
const TEXT_KEYWORDS = new Set([
  'left',
  'center',
  'right',
  'justify',
  'start',
  'end',
  'wrap',
  'nowrap',
  'balance',
  'pretty',
  'ellipsis',
  'clip',
]);
const BORDER_STYLES = /^(?:solid|dashed|dotted|double|hidden|none|collapse|separate|spacing-.+)$/;
const BG_KEYWORDS =
  /^(?:fixed|local|scroll|clip-.+|origin-.+|repeat(?:-.+)?|no-repeat|auto|cover|contain|center|top|bottom|left|right|(?:left|right)-(?:top|bottom)|(?:top|bottom)-(?:left|right)|blend-.+|none|linear-.+|radial(?:-.+)?|conic(?:-.+)?|size-.+|position-.+|image-.+)$/;
const NUMBER = /^\d+(?:\.\d+)?$/;
const PREFIX = /^(text|bg|border|ring|outline|fill|stroke|divide)(?:-(.+))?$/;

type Checker = (rest: string, theme: TailwindTheme) => boolean;

const isColor = (name: string, theme: TailwindTheme): boolean =>
  theme.colors.has(name) || COLOR_KEYWORDS.has(name);

const CHECKERS: Readonly<Record<string, Checker>> = {
  text: (rest, theme) =>
    TEXT_KEYWORDS.has(rest) ||
    TEXT_SIZES.has(rest) ||
    theme.textSizes.has(rest) ||
    isColor(rest, theme),
  bg: (rest, theme) => BG_KEYWORDS.test(rest) || isColor(rest, theme),
  border: (rest, theme) => {
    const side = /^[xytblrse](?:-(.*))?$/.exec(rest);
    if (side) {
      const remainder = side[1];
      return remainder === undefined || NUMBER.test(remainder) || isColor(remainder, theme);
    }
    return NUMBER.test(rest) || BORDER_STYLES.test(rest) || isColor(rest, theme);
  },
  ring: (rest, theme) => {
    if (rest.startsWith('offset-')) {
      const remainder = rest.slice('offset-'.length);
      return NUMBER.test(remainder) || isColor(remainder, theme);
    }
    return NUMBER.test(rest) || rest === 'inset' || isColor(rest, theme);
  },
  outline: (rest, theme) => {
    if (rest.startsWith('offset-')) return NUMBER.test(rest.slice('offset-'.length));
    return (
      NUMBER.test(rest) ||
      /^(?:none|hidden|dashed|dotted|double|solid)$/.test(rest) ||
      isColor(rest, theme)
    );
  },
  fill: (rest, theme) => rest === 'none' || isColor(rest, theme),
  stroke: (rest, theme) => rest === 'none' || NUMBER.test(rest) || isColor(rest, theme),
  divide: (rest, theme) =>
    /^[xy](?:-(?:reverse|\d+))?$/.test(rest) ||
    /^(?:solid|dashed|dotted|double|hidden|none)$/.test(rest) ||
    isColor(rest, theme),
};

// Variants are split on `:` outside brackets, so `data-[state=open]:bg-x` leaves `bg-x`.
function utilityOf(token: string): string {
  let depth = 0;
  let start = 0;
  for (let at = 0; at < token.length; at += 1) {
    const char = token.charAt(at);
    if (char === '[' || char === '(') depth += 1;
    else if (char === ']' || char === ')') depth -= 1;
    else if (char === ':' && depth === 0) start = at + 1;
  }
  return token.slice(start).replace(/^!|!$/g, '');
}

/**
 * Why Tailwind does not generate this class from the project theme, or undefined when it does or when the
 * class is outside the text, background, border, ring, outline, fill, stroke and divide families. An
 * arbitrary value (`text-[#123456]`) is not examined. The default Tailwind palette is not part of the
 * theme (UI-001), so `bg-gray-100` and `text-white` are reported.
 */
export function checkUtility(token: string, theme: TailwindTheme): string | undefined {
  const utility = utilityOf(token);
  if (utility.includes('[') || utility.includes('(')) return undefined;
  const withoutModifier = utility.replace(/\/.*$/, '');
  const match = PREFIX.exec(withoutModifier);
  const prefix = match?.[1];
  const rest = match?.[2];
  if (prefix === undefined || rest === undefined) return undefined;
  const checker = CHECKERS[prefix];
  if (checker === undefined || checker(rest, theme)) return undefined;
  return `"${token}" is not a Tailwind utility generated from the @theme of app/globals.css`;
}
