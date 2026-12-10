/// <reference types="vitest/globals" />

import * as core from '@uirouter/core';
import {
  getParams,
  parseUrl,
  splitHash,
  splitQuery,
  stripLastPathElement,
} from '../url-parts.js';

// The copies must answer as core 6.1.2 does; each case runs both.
const urls = [
  '',
  '/',
  '/a',
  '/a/b/',
  '/a/index.html',
  '/a?b=1',
  '/a?b=1&b=2&c#h',
  '#only',
  '?q',
  '/a#h?x',
  '/a?x#y?z',
  'http://host:8080/base/index.html',
];

const queries = ['', 'a=1', 'a=1&a=2&a=3', 'b', 'a=1&&b=2', 'x=1=2', 'a=&a'];

describe('url-parts', () => {
  it.each(urls)('splits %j as core does', (url) => {
    expect(splitHash(url)).toEqual(core.splitHash(url));
    expect(splitQuery(url)).toEqual(core.splitQuery(url));
    expect(stripLastPathElement(url)).toBe(core.stripLastPathElement(url));
  });

  it.each(urls)('parses %j as core does', (url) => {
    const { path, search, hash } = core.parseUrl(url);

    expect(parseUrl(url)).toEqual({ path, search, hash });
  });

  it.each(queries)('reads the query %j as core does', (query) => {
    expect(getParams(query)).toEqual(core.getParams(query));
  });

  // Core's getParams calls the result's own hasOwnProperty, which this name shadows.
  it('reads a query name that shadows an Object.prototype method', () => {
    expect(getParams('hasOwnProperty=1&hasOwnProperty=2')).toEqual({
      hasOwnProperty: ['1', '2'],
    });
  });
});
