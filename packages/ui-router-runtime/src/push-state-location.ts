/**
 * Core's HTML5 History (`pushState`/`replaceState`) location for the modular
 * runtime (#2636). Installing `pushStateLocationPlugin` is the only way this
 * module enters a bundle.
 *
 * @internal
 * @module
 */

import {
  brandLocation,
  browserGlobals,
  BrowserLocationConfig,
  buildUrl,
  composeBrowserUrl,
  installBrowserLocation,
  readBrowserUrl,
} from './browser-location.ts';
import type { BrowserDocument, BrowserWindow } from './browser-location.ts';
import { addListener } from './globals.ts';
import { searchValues } from './memory-location.ts';
import type { UIRouter } from './router.ts';
import type { RawParams } from './target-state.ts';
import type {
  LocationPlugin,
  LocationServices,
  UrlChangeEvent,
} from './url-service.ts';
import { splitUrl } from '@repo/router-url/url-parts';

/** The router members a browser location service reads: the url config, live, as core's services do. */
export interface BrowserLocationRouter {
  /** Installed with the location; read on each url read and write. */
  readonly urlService?: {
    /** The url config the location reads. */
    readonly config: {
      /** The base href path. */
      baseHref(): string;
    };
  };
}

/** A push-state service class the plugin builds in place of its own: a subclass, usually. */
export type PushStateLocationServiceClass = new (
  router: BrowserLocationRouter,
  window: BrowserWindow,
) => LocationServices;

/** Options for {@link pushStateLocationPlugin}. */
export interface PushStateLocationOptions {
  /** The base href, in place of the document's `<base href>`. */
  baseHref?: string;
  /** The window providing `location`, `history` and `popstate`; defaults to `globalThis`. */
  window?: BrowserWindow;
  /** The document to read `<base href>` from; defaults to the window's. */
  document?: BrowserDocument;
  /**
   * The service to install: a class the plugin builds with the router and
   * window, or an instance built by hand. Defaults to
   * {@link PushStateLocationService}.
   */
  service?: LocationServices | PushStateLocationServiceClass;
}

/** Core's `PushStateLocationService`: reads `location`, writes `history.pushState`/`replaceState`, listens to `popstate`. */
export class PushStateLocationService implements LocationServices {
  readonly #router: BrowserLocationRouter;
  readonly #window: BrowserWindow;
  readonly #listeners: ((event: UrlChangeEvent) => void)[] = [];

  readonly #onPopState = (event: UrlChangeEvent): void => {
    // Live, as core: a listener removed mid-notify isn't called, and one added is.
    // oxlint-disable-next-line unicorn/no-array-for-each -- forEach's fixed bound is core's order
    this.#listeners.forEach((listener) => listener(event));
  };

  constructor(
    router: BrowserLocationRouter,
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
   * url. Unlike core, `state` reaches the history entry.
   */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- opaque History API state value
  url(newUrl?: string, replace = true, state: unknown = null): string {
    if (newUrl !== undefined && newUrl !== this.#get()) {
      const fullUrl = composeBrowserUrl(newUrl, this.#baseHref());

      if (replace) this.#window.history.replaceState(state, '', fullUrl);
      else this.#window.history.pushState(state, '', fullUrl);

      // Live, as core: a listener removed mid-notify isn't called, and one added is.
      // oxlint-disable-next-line unicorn/no-array-for-each -- forEach's fixed bound is core's order
      this.#listeners.forEach((listener) => listener({ url: newUrl }));
    }

    return buildUrl(this);
  }

  /** The url's path, without the base href, query or hash. */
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

  /** Drops the listeners without calling them, unlike core, and stops listening to `popstate`. */
  dispose(): void {
    // Emptied in place, so a notify in progress stops.
    this.#listeners.length = 0;
    this.#window.removeEventListener('popstate', this.#onPopState, false);
  }

  #baseHref(): string {
    // SAFETY: the plugin installs the url service with this service; core reads its config the same way.
    return this.#router.urlService!.config.baseHref();
  }

  #get(): string {
    return readBrowserUrl(this.#window.location, this.#baseHref());
  }
}

/**
 * Core's `pushStateLocationPlugin`: the HTML5 History API location, with
 * `<base href>` support and optional `baseHref`, `window`, `document` and
 * `service` overrides.
 *
 * @example
 * ```ts nocheck
 * router.plugin(pushStateLocationPlugin);
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function pushStateLocationPlugin(
  router: UIRouter,
  options: PushStateLocationOptions = {},
): LocationPlugin {
  // SAFETY: as core's, outside a browser the plugin throws on first use.
  const win = options.window ?? (browserGlobals as BrowserWindow);
  const given = options.service;

  const service =
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a class or an instance
    typeof given === 'function'
      ? new given(router, win)
      : (given ?? new PushStateLocationService(router, win));

  const config = new BrowserLocationConfig(true, {
    baseHref: options.baseHref,
    location: win.location,
    document: options.document ?? win.document,
  });

  return installBrowserLocation(
    router,
    'vanilla.pushStateLocation',
    service,
    config,
  );
}
