import assert from 'node:assert/strict';
import { describe, it } from 'vitest';

import { compilePattern } from '../url-format.ts';
import type { ResolvedConfig } from '../url-format.ts';
import {
  compileRegExp,
  exec,
  format,
  resolveCompilerConfig,
} from '../url-matcher.ts';
import type { CompiledMatcher } from '../url-matcher.ts';

// A compiler that accepts array params, as ui-router-runtime's is: it supplies `splitArray`.
const compile = (
  pattern: string,
  params: ResolvedConfig['params'] = {},
): CompiledMatcher => {
  const compiled = compilePattern(
    pattern,
    {
      ...resolveCompilerConfig(),
      params,
      splitArray: (captured) => captured.split('-'),
    },
    undefined,
  );

  return { ...compiled, regexp: compileRegExp([compiled], true, false) };
};

describe('array params, with a compiler that splits them', () => {
  it('splits a path value before decoding each item', () => {
    const matcher = compile('/x/{ids[]:int}');

    assert.deepEqual(exec(matcher, '/x/7'), { 'ids[]': [7] });

    const words = compile('/x/:ids', { ids: { array: true } });

    assert.deepEqual(exec(words, '/x/a%2Db-c'), { ids: ['a-b', 'c'] });
    assert.deepEqual(exec(words, '/x/a'), { ids: ['a'] });
    assert.equal(format(words, { ids: ['a', 'b-c'] }), '/x/a-b%5C%2Dc');
  });

  it('reads an empty path value as absent', () => {
    const matcher = compile('/x/:ids[]');

    assert.deepEqual(exec(matcher, '/x/'), { 'ids[]': undefined });
    assert.equal(format(matcher, { 'ids[]': [] }), '/x/');
  });

  it('keeps a single search value in an array, unsplit', () => {
    const matcher = compile('/x?tags', { tags: { array: true } });

    assert.deepEqual(exec(matcher, '/x', { tags: 'a-b' }), { tags: ['a-b'] });
    assert.deepEqual(exec(matcher, '/x', { tags: ['a', 'b'] }), {
      tags: ['a', 'b'],
    });
    assert.deepEqual(exec(matcher, '/x'), { tags: undefined });
    assert.equal(format(matcher, { tags: 'a' }), '/x?tags=a');
  });

  it('keeps a value scalar without an array mode', () => {
    const matcher = compile('/x/:ids[]?tags', {
      'ids[]': { array: false },
      tags: { array: false },
    });

    assert.deepEqual(exec(matcher, '/x/a-b', { tags: '1' }), {
      'ids[]': 'a-b',
      tags: '1',
    });
  });

  it("wraps without splitting in a mode other than true, and rejects 'auto' in a path", () => {
    const matcher = compile('/x/:ids', { ids: { array: 1 } });

    assert.deepEqual(exec(matcher, '/x/a-b'), { ids: ['a-b'] });
    assert.throws(() => compile('/x/:ids', { ids: { array: 'auto' } }), {
      message: "'auto' array mode is for query parameters only",
    });
  });
});
