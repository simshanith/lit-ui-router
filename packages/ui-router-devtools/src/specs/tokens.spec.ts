import { parse, type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

import { styles } from '../element/styles.ts';
import { TOKENS, tokensCss, tokenValue, type TokenName } from '../tokens.ts';

// SAFETY: the keys of an `as const` literal are its names
const NAMES = Object.keys(TOKENS) as TokenName[];

const KNOWN = new Set<string>(NAMES);

// The `--uird-` colour declarations of the first rule with this selector.
const colours = (css: string, selector: string): Map<string, string> => {
  let rule: Rule | undefined;

  parse(css).walkRules((each) => {
    rule ??= each.selector === selector ? each : undefined;
  });

  if (!rule) throw new Error(`no ${selector} rule`);

  const found = new Map<string, string>();

  rule.walkDecls((decl) => {
    const name = decl.prop.replace(/^--uird-/, '');

    if (KNOWN.has(name)) found.set(name, decl.value);
  });

  return found;
};

const expected = new Map(NAMES.map((name) => [name, tokenValue(name)]));

describe('the token sheet', () => {
  it('declares every token on :root from the source', () => {
    expect(colours(tokensCss(), ':root')).toEqual(expected);
  });

  it('declares the same tokens on the element host', () => {
    expect(colours(styles.cssText, ':host')).toEqual(expected);
  });

  it('pairs follow color-scheme; derived tokens point at others', () => {
    expect(tokenValue('ink')).toBe(
      'light-dark(oklch(18% 0 none), oklch(95% 0 none))',
    );
    expect(tokenValue('on-red')).toBe('var(--uird-surface)');
  });
});
