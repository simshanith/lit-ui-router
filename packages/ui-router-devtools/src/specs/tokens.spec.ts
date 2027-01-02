import { parse, type Container, type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

import { styles } from '../element/styles.ts';
import {
  TOKENS,
  tokensCss,
  tokenValue,
  type TokenName,
} from '../element/tokens.ts';

// SAFETY: the keys of an `as const` literal are its names
const NAMES = Object.keys(TOKENS) as TokenName[];

const KNOWN = new Set<string>(NAMES);

// The `--uird-` colour declarations of the first rule with this selector, at the top level or in a `forced-colors` block.
const colours = (
  css: string,
  selector: string,
  forced = false,
): Map<string, string> => {
  let rule: Rule | undefined;
  let root: Container = parse(css);

  if (forced)
    root.walkAtRules('media', (media) => {
      if (media.params === '(forced-colors: active)') root = media;
    });

  root.walkRules((each) => {
    rule ??=
      each.selector.replace(/\s+/g, ' ') === selector &&
      (forced || each.parent?.type === 'root')
        ? each
        : undefined;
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

  it('replaces every token with a system colour under forced colours, on :root, the figure and the host alike', () => {
    const forced = colours(styles.cssText, ':host', true);

    expect([...forced.keys()]).toEqual(NAMES);
    expect(new Set(forced.values())).toEqual(
      new Set(['Canvas', 'CanvasText', 'Highlight']),
    );
    expect(forced.get('ink')).toBe('CanvasText');
    expect(forced.get('red')).toBe('CanvasText');
    expect(forced.get('on-red')).toBe('Canvas');
    expect(forced.get('select')).toBe('Highlight');
    expect(colours(tokensCss(), ':root, .uird-map', true)).toEqual(forced);
  });

  it('pairs follow color-scheme; derived tokens point at others', () => {
    expect(tokenValue('ink')).toBe(
      'light-dark(oklch(18% 0 none), oklch(95% 0 none))',
    );
    expect(tokenValue('on-red')).toBe('var(--uird-surface)');
  });
});
