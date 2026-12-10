import assert from 'node:assert/strict';
import { describe, it } from 'vitest';

import { splitUrl } from '../url-parts.ts';

describe('splitUrl', () => {
  it('splits path, search and hash', () => {
    assert.deepEqual(splitUrl('https://x.test/a?b=1#c'), {
      path: 'https://x.test/a',
      search: '?b=1',
      hash: '#c',
    });
  });

  it('returns empty parts that are absent', () => {
    assert.deepEqual(splitUrl('/a'), { path: '/a', search: '', hash: '' });
    assert.deepEqual(splitUrl('/a#h'), { path: '/a', search: '', hash: '#h' });
    assert.deepEqual(splitUrl('/a?s'), { path: '/a', search: '?s', hash: '' });
  });

  it('reads a ? after the first # as hash text', () => {
    assert.deepEqual(splitUrl('/a#h?x'), {
      path: '/a',
      search: '',
      hash: '#h?x',
    });
  });

  it('joins back to the url', () => {
    const url = '/a?b#c?d#e';
    const { path, search, hash } = splitUrl(url);

    assert.equal(path + search + hash, url);
  });
});
