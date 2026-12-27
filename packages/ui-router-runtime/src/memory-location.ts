/**
 * Core's in-memory location for the modular runtime (#2636): a url kept in
 * a variable, for a headless router, a test, or a server render. Installing
 * `memoryLocationPlugin` is the only way this module enters a bundle.
 *
 * @internal
 * @module
 */

import { addListener } from './globals.ts';
import type { UIRouter } from './router.ts';
import type { RawParams } from './target-state.ts';
import { installLocation } from './url-service.ts';
import type {
  LocationConfig,
  InstalledLocation,
  LocationServices,
  UrlChangeEvent,
} from './url-service.ts';
import { splitUrl } from '@repo/router-url/url-parts';

// Core's getParams: `a=1&a=2&b` to { a: ['1', '2'], b: '' }, values left encoded. Here so the memory location keeps its module set.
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

/** Core's `MemoryLocationService`: the url lives in memory, and setting it notifies listeners. */
export class MemoryLocationService implements LocationServices {
  #url: string | undefined;
  readonly #listeners: ((event: UrlChangeEvent) => void)[] = [];

  /** Gets, or sets and then gets, the url; in memory, replacing and pushing are the same. */
  url(newUrl?: string): string {
    if (newUrl !== undefined && newUrl !== this.#url) {
      this.#url = newUrl;

      // As core: a listener removed mid-notify isn't called, and one added waits for the next change.
      this.#listeners.forEach((listener) => listener({ url: newUrl }));
    }

    // Core's buildUrl: the url rebuilt from its parts.
    const { path, search, hash } = splitUrl(this.#url ?? '');

    const query = Object.entries(searchValues(search.slice(1)))
      .flatMap(([key, value]) =>
        (Array.isArray(value) ? value : [value]).map(
          (each) => `${key}=${String(each)}`,
        ),
      )
      .join('&');

    return path + (query ? `?${query}` : '') + (hash.length > 1 ? hash : '');
  }

  path(): string {
    return splitUrl(this.#url ?? '').path;
  }

  search(): RawParams {
    return searchValues(splitUrl(this.#url ?? '').search.slice(1));
  }

  hash(): string {
    return splitUrl(this.#url ?? '').hash.slice(1);
  }

  onChange(callback: (event: UrlChangeEvent) => void): () => void {
    return addListener(this.#listeners, callback);
  }

  // Drops the listeners without calling them, unlike core; emptied in place, so a notify in progress stops.
  dispose(): void {
    this.#listeners.length = 0;
  }
}

/** Core's `MemoryLocationConfig`: `http://localhost`, with the base href and html5 mode as configured. */
export class MemoryLocationConfig implements LocationConfig {
  readonly #html5Mode: boolean;
  readonly #baseHref: string;
  #hashPrefix = '';

  constructor(html5Mode = false, baseHref = '') {
    this.#html5Mode = html5Mode;
    this.#baseHref = baseHref;
  }

  port(): number {
    return 80;
  }

  protocol(): string {
    return 'http';
  }

  host(): string {
    return 'localhost';
  }

  baseHref(): string {
    return this.#baseHref;
  }

  html5Mode(): boolean {
    return this.#html5Mode;
  }

  hashPrefix(newPrefix?: string): string {
    if (newPrefix !== undefined) this.#hashPrefix = newPrefix;

    return this.#hashPrefix;
  }

  dispose(): void {
    // Nothing to let go of, as core's.
  }
}

/** Options for {@link memoryLocationPlugin}. */
export interface MemoryLocationOptions {
  /** Whether hrefs are paths (`/a/b`) rather than fragments (`#/a/b`); core's memory location uses fragments. */
  html5Mode?: boolean;
  /**
   * The base href the app is mounted under, such as `/docs/`; none by
   * default. Path hrefs go under it, as with a page's `<base href>`; a
   * fragment href carries it only when absolute. The location's own url stays
   * relative to it: `/a/b`, not `/docs/a/b`.
   */
  baseHref?: string;
}

/**
 * Core's `memoryLocationPlugin`, with the url shape and base href as options.
 *
 * @example
 * ```ts nocheck
 * router.plugin(memoryLocationPlugin, { html5Mode: true });
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function memoryLocationPlugin(
  router: UIRouter,
  options: MemoryLocationOptions = {},
): InstalledLocation {
  return installLocation(
    router,
    'vanilla.memoryLocation',
    new MemoryLocationService(),
    new MemoryLocationConfig(options.html5Mode, options.baseHref),
  );
}
