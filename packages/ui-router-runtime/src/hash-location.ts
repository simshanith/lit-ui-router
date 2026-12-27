/**
 * Core's hash (`#`) location for the modular runtime (#2636). Installing
 * `hashLocationPlugin` is the only way this module enters a bundle.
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
import type { BrowserDocument, HashWindow } from './browser-location.ts';
import { addListener } from './globals.ts';
import { searchValues } from './memory-location.ts';
import type { UIRouter } from './router.ts';
import type { RawParams } from './target-state.ts';
import type {
  InstalledLocation,
  LocationServices,
  UrlChangeEvent,
} from './url-service.ts';
import { splitUrl } from '@repo/router-url/url-parts';

/** The router members the hash location reads: the url config, live, as core's services do. */
export interface HashLocationRouter {
  /** Installed with the location; read on each url read and write. */
  readonly urlService?: {
    /** The url config the location reads. */
    readonly config: {
      /** The hash prefix: `!` for `#!/path` urls. */
      hashPrefix(): string;
    };
  };
}

/** A hash service class the plugin builds in place of its own: a subclass, usually. */
export type HashLocationServiceClass = new (
  router: HashLocationRouter,
  window: HashWindow,
) => LocationServices;

/** Options for {@link hashLocationPlugin}. */
export interface HashLocationOptions {
  /** The base href, in place of the document's `<base href>` or the page's path. */
  baseHref?: string;
  /** The window providing `location` and `hashchange`; defaults to `globalThis`. */
  window?: HashWindow;
  /** The document to read `<base href>` from; defaults to the window's. */
  document?: BrowserDocument;
  /**
   * The service to install: a class the plugin builds with the router and
   * window, or an instance built by hand. Defaults to
   * {@link HashLocationService}.
   */
  service?: LocationServices | HashLocationServiceClass;
}

/** Core's `HashLocationService`: reads and writes `location.hash`, listens to `hashchange`. */
export class HashLocationService implements LocationServices {
  readonly #router: HashLocationRouter;
  readonly #window: HashWindow;
  readonly #listeners: ((event: UrlChangeEvent) => void)[] = [];
  // The `location.hash` a rollback wrote, until its `hashchange` arrives.
  #rolledBack: string | undefined;

  readonly #onHashChange = (event: UrlChangeEvent): void => {
    const rolledBack = this.#rolledBack;
    this.#rolledBack = undefined;

    if (rolledBack === this.#window.location.hash) return;

    // As core: a listener removed mid-notify isn't called, and one added waits for the next change.
    this.#listeners.forEach((listener) => listener(event));
  };

  constructor(
    router: HashLocationRouter,
    // SAFETY: as core's, outside a browser the service throws on first use.
    window = browserGlobals as HashWindow,
  ) {
    this.#router = router;
    this.#window = window;
    brandLocation(this);
    window.addEventListener('hashchange', this.#onHashChange, false);
  }

  /**
   * Gets, or sets and then gets, the url. As core's, a write notifies no
   * listener: `hashchange` does. Unlike core, a write puts the hash prefix
   * back, and a `replace` write replaces the history entry rather than
   * adding one, so a redirect leaves no entry that redirects again on Back.
   * A rejected url is put back by {@link HashLocationService.rollback}.
   */
  url(newUrl?: string, replace = true): string {
    if (newUrl !== undefined && newUrl !== this.#get()) {
      // The setter drops one leading `#`; the replace does the same.
      const hash = (this.#prefix() + newUrl).replace(/^#/, '');
      const location = this.#window.location;

      // The page's own url, not a relative `#`, which resolves against `<base href>`.
      if (replace) location.replace(`${location.href.split('#')[0]}#${hash}`);
      else location.hash = hash;
    }

    return buildUrl(this);
  }

  /**
   * Core's rollback: sets `location.hash`, which adds an entry, so a rejected
   * Back keeps the entry it left. Swallows the `hashchange` it causes.
   */
  rollback(url: string): true {
    const location = this.#window.location;

    if (url !== this.#get()) {
      const before = location.hash;
      location.hash = this.#prefix() + url;

      if (location.hash !== before) this.#rolledBack = location.hash;
    }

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

  /** Drops the listeners without calling them, unlike core, and stops listening to `hashchange`. */
  dispose(): void {
    // Emptied in place, so a notify in progress stops.
    this.#listeners.length = 0;
    this.#window.removeEventListener('hashchange', this.#onHashChange, false);
  }

  #prefix(): string {
    // SAFETY: the plugin installs the url service with this service; core reads its config the same way.
    return this.#router.urlService!.config.hashPrefix();
  }

  // Core's trimHashVal, then, unlike core, the hash prefix its hrefs add.
  #get(): string {
    const url = this.#window.location.hash.replace(/^#/, '');
    const prefix = this.#prefix();

    return prefix && url.startsWith(prefix) ? url.slice(prefix.length) : url;
  }
}

/**
 * Core's `hashLocationPlugin`: the location in the url's hash (`#/path`), so
 * an app needs no server rewrites, with optional `baseHref`, `window`,
 * `document` and `service` overrides. `urlService.config.hashPrefix('!')`
 * gives `#!/path` urls.
 *
 * @example
 * ```ts nocheck
 * router.plugin(hashLocationPlugin);
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function hashLocationPlugin(
  router: UIRouter,
  options: HashLocationOptions = {},
): InstalledLocation {
  // SAFETY: as core's, outside a browser the plugin throws on first use.
  const win = options.window ?? (browserGlobals as HashWindow);
  const given = options.service;

  const service =
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a class or an instance
    typeof given === 'function'
      ? new given(router, win)
      : (given ?? new HashLocationService(router, win));

  const config = new BrowserLocationConfig(false, {
    baseHref: options.baseHref,
    location: win.location,
    document: options.document ?? win.document,
  });

  return installBrowserLocation(
    router,
    'vanilla.hashBangLocation',
    service,
    config,
  );
}
