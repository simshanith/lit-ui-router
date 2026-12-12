/**
 * Shared url query parsing and rebuilding for location services (#2636).
 *
 * @internal
 * @module
 */

import type { RawParams } from './target-state.ts';
import { splitUrl } from '@repo/router-url/url-parts';

// Core's getParams: `a=1&a=2&b` to { a: ['1', '2'], b: '' }, values left encoded.
export const searchValues = (query: string): RawParams => {
  const values: RawParams = {};

  for (const pair of query.split('&')) {
    if (!pair) continue;
    const cut = pair.indexOf('=');
    const key = cut === -1 ? pair : pair.slice(0, cut);
    const value = cut === -1 ? '' : pair.slice(cut + 1);
    const prior: unknown = Object.hasOwn(values, key) ? values[key] : undefined;

    // defineProperty, so a `__proto__` key stays a key.
    Object.defineProperty(values, key, {
      value:
        prior === undefined
          ? value
          : Array.isArray(prior)
            ? // SAFETY: an array here is one this loop built.
              [...(prior as unknown[]), value]
            : [prior, value],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  return values;
};

// Core's buildUrl: the url rebuilt from its parts.
export const buildUrl = (url: string): string => {
  const { path, search, hash } = splitUrl(url);

  const query = Object.entries(searchValues(search.slice(1)))
    .flatMap(([key, value]) =>
      (Array.isArray(value) ? value : [value]).map(
        (each) => `${key}=${String(each)}`,
      ),
    )
    .join('&');

  return path + (query ? `?${query}` : '') + (hash.length > 1 ? hash : '');
};
