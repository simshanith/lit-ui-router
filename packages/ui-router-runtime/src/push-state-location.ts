/**
 * Core's HTML5 History (`pushState`/`replaceState`) location for the modular
 * runtime (#2636). Installing `pushStateLocationPlugin` is the only way this
 * module enters a bundle.
 *
 * @internal
 * @module
 */

import {
  BrowserLocationConfig,
  composeBrowserUrl,
  readBrowserUrl,
  resolveBrowserHost,
} from './browser-location.ts';
import type { BrowserDocument, BrowserWindow } from './browser-location.ts';
import { addListener } from './globals.ts';
import { buildUrl, searchValues } from './location-utils.ts';
import type { UIRouter } from './router.ts';
import type { RawParams } from './target-state.ts';
import { installLocation } from './url-service.ts';
import type {
  LocationConfig,
  LocationPlugin,
  LocationServices,
  UrlChangeEvent,
} from './url-service.ts';
import { splitUrl } from '@repo/router-url/url-parts';

/** Options for {@link pushStateLocationPlugin}. */
export interface PushStateLocationOptions {
  /** Overrides the document's `<base href>` path for this router. */
  baseHref?: string;
  /** Browser window providing `location`, `history`, and `popstate` events; defaults to `globalThis`. */
  window?: BrowserWindow;
  /** Document queried for `<base href>`; defaults to `window.document` when `window` is passed, or `globalThis.document`. */
  document?: BrowserDocument;
}

/** Core's `PushStateLocationService`: reads `location`, writes `history.pushState`/`replaceState`, listens to `popstate`. */
export class PushStateLocationService implements LocationServices {
  readonly #window: BrowserWindow;
  readonly #config: LocationConfig;
  #listeners: ((event: UrlChangeEvent) => void)[] = [];

  readonly #onPopState = (event: UrlChangeEvent): void => {
    // Live, as core: a listener removed mid-notify isn't called, and one added is.
    // oxlint-disable-next-line unicorn/no-array-for-each -- forEach's fixed bound is core's order
    this.#listeners.forEach((listener) => listener(event));
  };

  constructor(window: BrowserWindow, config: LocationConfig) {
    this.#window = window;
    this.#config = config;
    this.#window.addEventListener('popstate', this.#onPopState, false);
  }

  /** Gets, or sets via `history.pushState`/`replaceState` and then gets, the url. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- opaque History API state value
  url(newUrl?: string, replace = true, state?: unknown): string {
    if (newUrl !== undefined && newUrl !== this.#get()) {
      const fullUrl = composeBrowserUrl(newUrl, this.#config.baseHref());

      if (replace)
        this.#window.history.replaceState(state ?? null, '', fullUrl);
      else this.#window.history.pushState(state ?? null, '', fullUrl);

      // Live, as core: a listener removed mid-notify isn't called, and one added is.
      // oxlint-disable-next-line unicorn/no-array-for-each -- forEach's fixed bound is core's order
      this.#listeners.forEach((listener) => listener({ url: newUrl }));
    }

    return buildUrl(this.#get());
  }

  path(): string {
    return splitUrl(this.#get()).path;
  }

  search(): RawParams {
    return searchValues(splitUrl(this.#get()).search.slice(1));
  }

  hash(): string {
    return splitUrl(this.#get()).hash.slice(1);
  }

  onChange(callback: (event: UrlChangeEvent) => void): () => void {
    return addListener(this.#listeners, callback);
  }

  dispose(): void {
    this.#listeners = [];
    this.#window.removeEventListener('popstate', this.#onPopState, false);
  }

  #get(): string {
    return readBrowserUrl(this.#window.location, this.#config.baseHref());
  }
}

/**
 * Core's `pushStateLocationPlugin`: HTML5 History API location with `<base href>`
 * support and optional `baseHref` / `window` / `document` overrides.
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
  const { win, doc } = resolveBrowserHost(options);

  const config = new BrowserLocationConfig(true, {
    baseHref: options.baseHref,
    location: win.location,
    document: doc,
  });

  const service = new PushStateLocationService(win, config);

  try {
    return installLocation(
      router,
      'vanilla.pushStateLocation',
      service,
      config,
    );
  } catch (error) {
    service.dispose();
    throw error;
  }
}
