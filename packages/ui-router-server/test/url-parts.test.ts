import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { pathOf, searchOf } from '../src/base-path.ts';
import { pageSubpath, subpathIn } from '../src/site-paths.ts';
import { splitUrl } from '@repo/router-url/url-parts';

describe('splitUrl', () => {
  const cases: [url: string, path: string, search: string, hash: string][] = [
    ['/a/b?x=1#f', '/a/b', '?x=1', '#f'],
    ['/a/b', '/a/b', '', ''],
    ['/a?x=1', '/a', '?x=1', ''],
    ['/a#f', '/a', '', '#f'],
    ['/a?', '/a', '?', ''],
    ['/a?#f', '/a', '?', '#f'],
    ['/a#f?x=1', '/a', '', '#f?x=1'],
    ['/a?x=1#f?y=2', '/a', '?x=1', '#f?y=2'],
    ['', '', '', ''],
    ['https://example.test/a?x=1#f', 'https://example.test/a', '?x=1', '#f'],
  ];

  for (const [url, path, search, hash] of cases)
    it(`splits '${url}'`, () => {
      const parts = splitUrl(url);
      assert.deepEqual(parts, { path, search, hash });
      assert.equal(parts.path + parts.search + parts.hash, url);
    });
});

describe('searchOf', () => {
  it('keeps the search and drops the fragment', () => {
    assert.equal(searchOf('/a?x=1#f'), '?x=1');
    assert.equal(searchOf('/a#f?x=1'), '');
    assert.equal(searchOf('/a'), '');
  });
});

describe('pathOf', () => {
  it('drops the origin, query and fragment', () => {
    assert.equal(pathOf('https://example.test/a?x=1#f'), '/a');
    assert.equal(pathOf('/a#f?x=1'), '/a');
  });
});

describe('subpathIn', () => {
  it('returns the path within the mount, or null past a segment boundary', () => {
    assert.equal(subpathIn('/', '/a'), '/a');
    assert.equal(subpathIn('/app', '/app'), '');
    assert.equal(subpathIn('/app', '/app/x'), '/x');
    assert.equal(subpathIn('/app', '/apple'), null);
  });
});

describe('pageSubpath', () => {
  it('drops trailing slashes and keeps a path the mount does not own', () => {
    assert.equal(pageSubpath('/', '/'), '');
    assert.equal(pageSubpath('/', '/a/'), '/a');
    assert.equal(pageSubpath('/app/', '/app'), '');
    assert.equal(pageSubpath('/app', '/app/x/'), '/x');
    assert.equal(pageSubpath('/app', '/apple'), '/apple');
  });
});
