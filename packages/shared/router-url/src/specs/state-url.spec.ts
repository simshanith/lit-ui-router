import assert from 'node:assert/strict';
import { describe, it } from 'vitest';

import {
  appendUrl,
  dottedParent,
  isPatternUrl,
  splitSearch,
} from '../state-url.ts';

describe('splitSearch', () => {
  it('splits at the first ?', () => {
    assert.deepEqual(splitSearch('/a?b=1?c'), ['/a', 'b=1?c']);
  });

  it('returns an empty search without a ?', () => {
    assert.deepEqual(splitSearch('/a'), ['/a', '']);
  });
});

describe('isPatternUrl', () => {
  it('is false for a string url, null and undefined', () => {
    assert.equal(isPatternUrl('/a'), false);
    assert.equal(isPatternUrl(null), false);
    assert.equal(isPatternUrl(undefined), false);
  });

  it('is true for a urlPattern() object behind its string type', () => {
    // SAFETY: urlPattern() returns a frozen object typed as its string url.
    assert.equal(isPatternUrl(Object.freeze({}) as string), true);
  });
});

describe('appendUrl', () => {
  it('joins paths', () => {
    assert.equal(appendUrl('/a', '/b'), '/a/b');
  });

  it("keeps both search parts, the parent's first", () => {
    assert.equal(appendUrl('/a?x', '/b?y'), '/a/b?x&y');
    assert.equal(appendUrl('/a?x', '/b'), '/a/b?x');
    assert.equal(appendUrl('/a', '/b?y'), '/a/b?y');
  });
});

describe('dottedParent', () => {
  it("returns a dotted name's prefix", () => {
    assert.equal(dottedParent('a.b.c'), 'a.b');
  });

  it('returns undefined for an undotted name', () => {
    assert.equal(dottedParent('a'), undefined);
  });

  it('keeps a future-state suffix', () => {
    assert.equal(dottedParent('a.b.**'), 'a.b');
    assert.equal(dottedParent('a.**'), 'a');
  });
});
