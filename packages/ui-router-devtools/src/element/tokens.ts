/**
 * The panel's public colour tokens, the `--uird-*` custom properties without their prefix.
 * A pair is a light and a dark value, in that order; a single value is derived from other tokens.
 * The element's `:host` block and `ui-router-devtools/tokens.css` are both generated from it.
 *
 * @example
 * ```ts
 * import { TOKENS } from 'ui-router-devtools/tokens';
 *
 * const [light, dark] = TOKENS.ink;
 * console.log(light, dark);
 * ```
 */
export const TOKENS = {
  /** The panel's background, and the halo that keeps a line clear of what it crosses. */
  surface: ['oklch(99% 0 none)', 'oklch(19% 0 none)'],
  /** A raised or selected row, a hovered node and the timeline's marked ticks. */
  'surface-raised': ['oklch(96% 0 none)', 'oklch(24% 0 none)'],
  /** Text, lines and arrowheads. */
  ink: ['oklch(18% 0 none)', 'oklch(95% 0 none)'],
  /** Secondary text: counts, units, tags and marks. */
  muted: ['oklch(47% 0 none)', 'oklch(74% 0 none)'],
  /** Dividers between sections and panes. */
  rule: ['oklch(88% 0 none)', 'oklch(33% 0 none)'],
  /** A box's border where no depth colour applies, and inactive glyphs. */
  'rule-strong': ['oklch(58% 0 none)', 'oklch(60% 0 none)'],
  /** Errors and faults. */
  red: ['oklch(53% 0.2 28)', 'oklch(72% 0.17 28)'],
  /** A mark drawn on red, such as the cross in a fault glyph. */
  'on-red': ['var(--uird-surface)'],
  /** What a transition in focus enters or retains. */
  active: ['oklch(50% 0.15 255)', 'oklch(76% 0.11 250)'],
  /** What a transition in focus exits. */
  exit: ['oklch(62% 0.12 80)', 'oklch(83% 0.13 85)'],
  /** The ground of a state a transition in focus enters. */
  'active-wash': [
    'color-mix(in oklch, var(--uird-active) 12%, var(--uird-surface))',
  ],
  /** The identity colour of a top-level state; deeper states cycle through the four. */
  'depth-1': ['oklch(46% 0.19 275)', 'oklch(70% 0.15 275)'],
  /** The identity colour of a state at depth 2. */
  'depth-2': ['oklch(57% 0.1 185)', 'oklch(86% 0.12 185)'],
  /** The identity colour of a state at depth 3. */
  'depth-3': ['oklch(64% 0.125 85)', 'oklch(82% 0.13 85)'],
  /** The identity colour of a state at depth 4. */
  'depth-4': ['oklch(46% 0.17 345)', 'oklch(68% 0.13 345)'],
  /** The ring round a selected box. */
  select: ['var(--uird-ink)'],
} as const;

/** A token's name without its `--uird-` prefix. */
export type TokenName = keyof typeof TOKENS;

/** A token's CSS value: `light-dark()` for a pair, which follows `color-scheme`, or its derivation as written. */
export const tokenValue = (name: TokenName): string => {
  const value: readonly [string] | readonly [string, string] = TOKENS[name];

  return value.length === 2 ? `light-dark(${value[0]}, ${value[1]})` : value[0];
};

/** Every token as a custom property declaration, one per line. */
export const tokenDeclarations = (): string =>
  // SAFETY: the keys of an `as const` literal are its names
  (Object.keys(TOKENS) as TokenName[])
    .map((name) => `--uird-${name}: ${tokenValue(name)};`)
    .join('\n');

// SVG fill and stroke are not forced by the user agent, so every token has a system colour.
const FORCED = {
  surface: 'Canvas',
  'surface-raised': 'Canvas',
  ink: 'CanvasText',
  muted: 'CanvasText',
  rule: 'CanvasText',
  'rule-strong': 'CanvasText',
  red: 'CanvasText',
  'on-red': 'Canvas',
  active: 'CanvasText',
  exit: 'CanvasText',
  'active-wash': 'Canvas',
  'depth-1': 'CanvasText',
  'depth-2': 'CanvasText',
  'depth-3': 'CanvasText',
  'depth-4': 'CanvasText',
  select: 'Highlight',
} as const satisfies Record<TokenName, string>;

/**
 * The declarations that replace every token with a system colour, one per line, for a
 * `@media (forced-colors: active)` block. They are important, so a page's own colours give way to the user's.
 */
export const forcedTokenDeclarations = (): string =>
  Object.entries(FORCED)
    .map(([name, value]) => `--uird-${name}: ${value} !important;`)
    .join('\n');

const indent = (text: string, by: string) =>
  text
    .split('\n')
    .map((line) => `${by}${line}`)
    .join('\n');

/**
 * The text of `tokens.css`: every token on `:root`, so a page draws in the panel's colours,
 * and system colours under `forced-colors: active`, there and on a figure from `renderMapSvg`.
 */
export const tokensCss = (): string =>
  `/* ui-router-devtools colour tokens. light-dark() follows color-scheme, so a page that switches schemes by class sets color-scheme with it. */
:root {
${indent(tokenDeclarations(), '  ')}
}

@media (forced-colors: active) {
  :root,
  .uird-map {
${indent(forcedTokenDeclarations(), '    ')}
  }
}
`;
