/**
 * Hash (`#/path`) urls written with the History API, beyond core (#2824).
 * Installing `hashHistoryLocationPlugin` is the only way this module enters
 * a bundle.
 *
 * @internal
 * @module
 */

import {
  brandLocation,
  browserGlobals,
  BrowserLocationConfig,
  buildUrl,
  installBrowserLocation,
} from './browser-location.ts';
import type { BrowserDocument, BrowserWindow } from './browser-location.ts';
import { addListener } from './globals.ts';
import type { HashLocationRouter } from './hash-location.ts';
import { composeHashUrl, readHashUrl } from './hash-url.ts';
import { searchValues } from './memory-location.ts';
import type { UIRouter } from './router.ts';
import type { RawParams } from './target-state.ts';
import type {
  InstalledLocation,
  LocationServices,
  UrlChangeEvent,
} from './url-service.ts';
import { splitUrl } from '@repo/router-url/url-parts';

/** A hash-history service class the plugin builds in place of its own: a subclass, usually. */
export type HashHistoryLocationServiceClass = new (
  router: HashLocationRouter,
  window: BrowserWindow,
) => LocationServices;

/** Options for {@link hashHistoryLocationPlugin}. */
export interface HashHistoryLocationOptions {
  /** The base href, in place of the document's `<base href>` or the page's path. */
  baseHref?: string;
  /** The window providing `location`, `history` and `popstate`; defaults to `globalThis`. */
  window?: BrowserWindow;
  /** The document to read `<base href>` from; defaults to the window's. */
  document?: BrowserDocument;
  /**
   * The service to install: a class the plugin builds with the router and
   * window, or an instance built by hand. Defaults to
   * {@link HashHistoryLocationService}.
   */
  service?: LocationServices | HashHistoryLocationServiceClass;
}

/**
 * Reads the url from `location.hash`, as `HashLocationService` does, but
 * writes it with `history.pushState`/`replaceState` on the page's own path
 * and listens to `popstate`.
 */
export class HashHistoryLocationService implements LocationServices {
  readonly #router: HashLocationRouter;
  readonly #window: BrowserWindow;
  readonly #listeners: ((event: UrlChangeEvent) => void)[] = [];

  readonly #onPopState = (event: UrlChangeEvent): void => {
    // As core: a listener removed mid-notify isn't called, and one added waits for the next change.
    this.#listeners.forEach((listener) => listener(event));
  };

  constructor(
    router: HashLocationRouter,
    // SAFETY: as core's, outside a browser the service throws on first use.
    window = browserGlobals as BrowserWindow,
  ) {
    this.#router = router;
    this.#window = window;
    brandLocation(this);
    window.addEventListener('popstate', this.#onPopState, false);
  }

  /**
   * Gets, or sets with `history.pushState`/`replaceState` and then gets, the
   * url, as the push-state service does: `state` reaches the history entry,
   * and a write notifies the listeners. The hash prefix is put back.
   */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- opaque History API state value
  url(newUrl?: string, replace = true, state: unknown = null): string {
    if (newUrl !== undefined && newUrl !== this.#get()) {
      const fullUrl = this.#compose(newUrl);

      if (replace) this.#window.history.replaceState(state, '', fullUrl);
      else this.#window.history.pushState(state, '', fullUrl);

      // As core: a listener removed mid-notify isn't called, and one added waits for the next change.
      this.#listeners.forEach((listener) => listener({ url: newUrl }));
    }

    return buildUrl(this);
  }

  /**
   * Puts the url back with a `pushState`, which adds an entry, so a rejected
   * Back keeps the entry it left. `pushState` fires no event, so there is
   * nothing to swallow.
   */
  rollback(url: string): true {
    if (url !== this.#get())
      this.#window.history.pushState(null, '', this.#compose(url));

    return true;
  }

  /** The url's path, without the query or hash. */
  path(): string {
    return splitUrl(this.#get()).path;
  }

  /** The url's query parameters, values left encoded. */
  search(): RawParams {
    return searchValues(splitUrl(this.#get()).search.slice(1));
  }

  /** The url's hash, without `#`. */
  hash(): string {
    return splitUrl(this.#get()).hash.slice(1);
  }

  /** Listens for url changes; returns the deregister function. */
  onChange(callback: (event: UrlChangeEvent) => void): () => void {
    return addListener(this.#listeners, callback);
  }

  /** Drops the listeners without calling them and stops listening to `popstate`. */
  dispose(): void {
    // Emptied in place, so a notify in progress stops.
    this.#listeners.length = 0;
    this.#window.removeEventListener('popstate', this.#onPopState, false);
  }

  #prefix(): string {
    // SAFETY: the plugin installs the url service with this service; core reads its config the same way.
    return this.#router.urlService!.config.hashPrefix();
  }

  #compose(url: string): string {
    return composeHashUrl(url, this.#window.location, this.#prefix());
  }

  #get(): string {
    return readHashUrl(this.#window.location, this.#prefix());
  }
}

/**
 * The hash (`#/path`) location on the History API: hash urls, as
 * `hashLocationPlugin`'s, written with `pushState`/`replaceState` so writes
 * carry `state`, a `<base href>` can't turn a write into a page load, and a
 * rejected Back keeps its history entry. Core has no such location;
 * `hashLocationPlugin` stays the core-compatible one.
 *
 * @example
 * ```ts nocheck
 * router.plugin(hashHistoryLocationPlugin);
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function hashHistoryLocationPlugin(
  router: UIRouter,
  options: HashHistoryLocationOptions = {},
): InstalledLocation {
  // SAFETY: as core's, outside a browser the plugin throws on first use.
  const win = options.window ?? (browserGlobals as BrowserWindow);
  const given = options.service;

  const service =
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a class or an instance
    typeof given === 'function'
      ? new given(router, win)
      : (given ?? new HashHistoryLocationService(router, win));

  const config = new BrowserLocationConfig(false, {
    baseHref: options.baseHref,
    location: win.location,
    document: options.document ?? win.document,
  });

  return installBrowserLocation(
    router,
    'vanilla.hashHistoryLocation',
    service,
    config,
  );
}
