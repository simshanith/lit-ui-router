/**
 * The panel's public colour tokens as data, the source of the element's `:host` block and of
 * `ui-router-devtools/tokens.css`.
 *
 * @module
 */

/**
 * The panel's public colour tokens, the `--uird-*` custom properties without their prefix.
 * A pair is a light and a dark value; a string is derived from other tokens.
 * The element's `:host` block and `ui-router-devtools/tokens.css` are both generated from it.
 *
 * @example
 * ```ts
 * import { TOKENS } from 'ui-router-devtools/tokens';
 *
 * const { light, dark } = TOKENS.ink;
 * console.log(light, dark);
 * ```
 */
export const TOKENS = {
  surface: { light: 'oklch(99% 0 none)', dark: 'oklch(19% 0 none)' },
  'surface-raised': { light: 'oklch(96% 0 none)', dark: 'oklch(24% 0 none)' },
  ink: { light: 'oklch(18% 0 none)', dark: 'oklch(95% 0 none)' },
  muted: { light: 'oklch(47% 0 none)', dark: 'oklch(74% 0 none)' },
  rule: { light: 'oklch(88% 0 none)', dark: 'oklch(33% 0 none)' },
  'rule-strong': { light: 'oklch(58% 0 none)', dark: 'oklch(60% 0 none)' },
  red: { light: 'oklch(53% 0.2 28)', dark: 'oklch(72% 0.17 28)' },
  'on-red': 'var(--uird-surface)',
  active: { light: 'oklch(50% 0.15 255)', dark: 'oklch(76% 0.11 250)' },
  exit: { light: 'oklch(62% 0.12 80)', dark: 'oklch(83% 0.13 85)' },
  'active-wash':
    'color-mix(in oklch, var(--uird-active) 12%, var(--uird-surface))',
  'depth-1': { light: 'oklch(46% 0.19 275)', dark: 'oklch(70% 0.15 275)' },
  'depth-2': { light: 'oklch(57% 0.1 185)', dark: 'oklch(86% 0.12 185)' },
  'depth-3': { light: 'oklch(64% 0.125 85)', dark: 'oklch(82% 0.13 85)' },
  'depth-4': { light: 'oklch(46% 0.17 345)', dark: 'oklch(68% 0.13 345)' },
  select: 'var(--uird-ink)',
} as const;

/** A token's name without its `--uird-` prefix. */
export type TokenName = keyof typeof TOKENS;

/** A token's CSS value: `light-dark()` for a pair, which follows `color-scheme`, or its derivation as written. */
export const tokenValue = (name: TokenName): string => {
  const value: string | { light: string; dark: string } = TOKENS[name];

  return typeof value === 'string'
    ? value
    : `light-dark(${value.light}, ${value.dark})`;
};

/** Every token as a custom property declaration, one per line. */
export const tokenDeclarations = (): string =>
  // SAFETY: the keys of an `as const` literal are its names
  (Object.keys(TOKENS) as TokenName[])
    .map((name) => `--uird-${name}: ${tokenValue(name)};`)
    .join('\n');

/** The text of `tokens.css`: every token on `:root`, so a page draws in the panel's colours. */
export const tokensCss = (): string =>
  `/* ui-router-devtools colour tokens. light-dark() follows color-scheme, so a page that switches schemes by class sets color-scheme with it. */
:root {
${tokenDeclarations()
  .split('\n')
  .map((line) => `  ${line}`)
  .join('\n')}
}
`;
