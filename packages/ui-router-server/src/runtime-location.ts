/**
 * Core's in-memory location for the modular runtime (#2636): a url kept in
 * a variable, for a headless router, a test, or a server render. Installing
 * `memoryLocationPlugin` is the only way this module enters a bundle.
 *
 * @internal
 * @module
 */

import type { UIRouter } from './runtime-router.ts';
import type { RawParams } from './runtime-target-state.ts';
import { installLocation } from './runtime-url-service.ts';
import type {
  LocationConfig,
  LocationPlugin,
  LocationServices,
  UrlChangeEvent,
} from './runtime-url-service.ts';
import { splitUrl } from '@repo/router-url/url-parts';

// Core's getParams: `a=1&a=2&b` to { a: ['1', '2'], b: '' }, values left encoded.
const searchValues = (query: string): RawParams => {
  const values: RawParams = {};

  for (const pair of query.split('&')) {
    if (!pair) continue;
    const cut = pair.indexOf('=');
    const key = cut === -1 ? pair : pair.slice(0, cut);
    const value = cut === -1 ? '' : pair.slice(cut + 1);
    const prior = Object.hasOwn(values, key) ? values[key] : undefined;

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
  #listeners: ((event: UrlChangeEvent) => void)[] = [];

  /** Gets, or sets and then gets, the url; in memory, replacing and pushing are the same. */
  url(newUrl?: string): string {
    if (newUrl !== undefined && newUrl !== this.#url) {
      this.#url = newUrl;

      // Live, as core: a listener removed mid-notify isn't called, and one added is.
      // oxlint-disable-next-line unicorn/no-array-for-each -- forEach's fixed bound is core's order
      this.#listeners.forEach((listener) => listener({ url: newUrl }));
    }

    // Core's buildUrl: the url rebuilt from its parts.
    const query = Object.entries(this.search())
      .flatMap(([key, value]) =>
        (Array.isArray(value) ? value : [value]).map(
          (each) => `${key}=${String(each)}`,
        ),
      )
      .join('&');

    const hash = this.hash();

    return this.path() + (query ? `?${query}` : '') + (hash ? `#${hash}` : '');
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
    this.#listeners.push(callback);

    return () => {
      const index = this.#listeners.indexOf(callback);

      if (index >= 0) this.#listeners.splice(index, 1);
    };
  }

  // Core also calls each listener once, with no event; the runtime doesn't port that.
  dispose(): void {
    this.#listeners = [];
  }
}

/** Core's `MemoryLocationConfig`: `http://localhost`, no base, html5 as configured. */
export class MemoryLocationConfig implements LocationConfig {
  readonly #html5Mode: boolean;
  #hashPrefix = '';

  constructor(html5Mode = false) {
    this.#html5Mode = html5Mode;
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
    return '';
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
}

/**
 * Core's `memoryLocationPlugin`, with the url shape as an option.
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
): LocationPlugin {
  return installLocation(
    router,
    'vanilla.memoryLocation',
    new MemoryLocationService(),
    new MemoryLocationConfig(options.html5Mode),
  );
}
