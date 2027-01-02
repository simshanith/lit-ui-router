import { parse } from 'postcss';
import { expect, it } from 'vitest';

import { styles } from '../element/styles.ts';

// A browser that can't parse one selector drops the whole list, and every test browser parses this one.
it('keeps `:popover-open` out of selector lists', () => {
  const lists: string[][] = [];

  parse(styles.cssText).walkRules(/:popover-open/, (rule) => {
    lists.push(rule.selectors);
  });

  expect(lists).toEqual([
    ['.pill:not(:popover-open)'],
    ['.panel:popover-open'],
  ]);
});
