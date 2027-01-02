/**
 * An in-memory location that keeps its history, beyond core: an entry list
 * with an index, for an app whose host has no session history, such as a
 * native one. Installing `memoryHistoryLocationPlugin` is the only way this
 * module enters a bundle.
 *
 * @internal
 * @module
 */

import {
  brandLocation,
  buildUrl,
  installBrowserLocation,
} from './browser-location.ts';
import { addListener } from './globals.ts';
import { MemoryLocationConfig, searchValues } from './memory-location.ts';
import type { MemoryLocationOptions } from './memory-location.ts';
import { RejectType } from './rejection.ts';
import type { UIRouter } from './router.ts';
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';
import type {
  InstalledLocation,
  LocationServices,
  UrlChangeEvent,
} from './url-service.ts';
import { splitUrl } from '@repo/router-url/url-parts';

/**
 * One entry of a {@link MemoryHistory}.
 *
 * @experimental
 */
export interface MemoryHistoryEntry {
  /** The entry's url, relative to the base href. */
  readonly url: string;
}

/**
 * A history as plain data: `JSON.stringify` saves it, and the plugin's
 * `history` option restores it.
 *
 * @experimental
 */
export interface MemoryHistory {
  /** The entries, oldest first. */
  readonly entries: readonly MemoryHistoryEntry[];
  /** The current entry's position in `entries`; -1 when there are none. */
  readonly index: number;
}

/**
 * Options for {@link memoryHistoryLocationPlugin}.
 *
 * @experimental
 */
export interface MemoryHistoryLocationOptions extends MemoryLocationOptions {
  /**
   * The history to start with: a saved one, or for a deep link the entries
   * Back should go through. Empty by default. An index outside the entries
   * becomes the nearest one.
   */
  history?: MemoryHistory | undefined;
}

// Whether a url sync started the transition, or the one it redirects from.
const fromUrl = (transition: Transition): boolean => {
  const from = transition.redirectedFrom();

  return from ? fromUrl(from) : transition.options().source === 'url';
};

/**
 * A memory location with a history: writes push or replace an entry, and
 * `back()` and `forward()` move between entries as a browser's buttons do.
 *
 * @experimental
 */
export class MemoryHistoryLocationService implements LocationServices {
  readonly #router: UIRouter;
  readonly #listeners: ((event: UrlChangeEvent) => void)[] = [];
  readonly #stopTracking: () => void;
  // Never mutated, so putting a refused navigation back is one assignment.
  #history: MemoryHistory;
  // The history as of the last successful transition.
  #settled: MemoryHistory;
  // The newest transition still running; not globals.transition, which waits for onBefore hooks.
  #running: Transition | undefined;

  constructor(router: UIRouter, history?: MemoryHistory) {
    const entries = (history?.entries ?? []).map(({ url }) => ({ url }));

    this.#router = router;
    this.#history = this.#settled = {
      entries,
      // Clamped, so a damaged save can't stop every launch.
      index: Math.min(
        Math.max(Math.trunc(history?.index || 0), 0),
        entries.length - 1,
      ),
    };
    brandLocation(this);

    const { transitionService } = router;

    const stopCreate = transitionService.onCreate({}, (transition) => {
      // The one already going there carries on.
      if (transition._ignoredReason() === 'SameAsPending') return;

      const clear = () => {
        if (this.#running === transition) this.#running = undefined;
      };

      this.#running = transition;
      transition.promise.then(clear, clear);
    });

    const stopSuccess = transitionService.onSuccess(
      {},
      () => {
        this.#settled = this.#history;
      },
      // Right after the url-writing hook (9999).
      { priority: 9998 },
    );

    this.#stopTracking = () => {
      stopCreate();
      stopSuccess();
    };
  }

  /** The entries and the current index, as plain data to save. */
  get history(): MemoryHistory {
    return this.#history;
  }

  /**
   * Whether {@link back} would take a press: there is an earlier entry, or a
   * move to the first one is still waiting on its transition.
   */
  get canGoBack(): boolean {
    return (
      this.#history.index > 0 ||
      (this.#history !== this.#settled && this.#running !== undefined)
    );
  }

  /**
   * Gets, or sets and then gets, the url. As the browser locations', a write
   * replaces the current entry unless `replace` is `false`; a push drops the
   * entries after the current one. `state` is not kept.
   */
  url(newUrl?: string, replace = true): string {
    const { entries, index } = this.#history;

    if (newUrl !== undefined && newUrl !== entries[index]?.url) {
      this.#write(newUrl, replace);
      this.#notify(newUrl);
    }

    return buildUrl(this);
  }

  /**
   * Moves to the previous entry, as Back does, and syncs it. Returns `false`
   * when there is none, which leaves the press to the host.
   */
  back(): boolean {
    const taken = this.canGoBack;
    this.#move(-1);

    return taken;
  }

  /** Moves to the next entry and syncs it; `false` when there is none. */
  forward(): boolean {
    return this.#move(1);
  }

  /**
   * Puts the whole history back after an aborted transition, entries and
   * index, so a refused Back leaves `[A, B]` at `B`. A move whose transition
   * is ignored, as one a parent redirects to the current state, keeps its
   * entry with the router's url, so repeated Backs still run out. Notifies no
   * listener. While a newer transition runs, it does nothing: that one
   * settles the history.
   */
  rollback(url: string, transition: Transition): true {
    if (this.#running && this.#running !== transition) return true;

    if (
      transition.error()?.type === RejectType.IGNORED &&
      fromUrl(transition)
    ) {
      this.#write(url, true);
      this.#settled = this.#history;
    } else this.#history = this.#settled;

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

  /** Drops the listeners without calling them, and stops watching transitions. */
  dispose(): void {
    // Emptied in place, so a notify in progress stops.
    this.#listeners.length = 0;
    this.#stopTracking();
  }

  #get(): string {
    return this.#history.entries[this.#history.index]?.url ?? '';
  }

  #write(url: string, replace: boolean): void {
    const { entries, index } = this.#history;
    const at = replace ? Math.max(index, 0) : index + 1;

    this.#history = {
      entries: [
        ...entries.slice(0, at),
        { url },
        ...(replace ? entries.slice(at + 1) : []),
      ],
      index: at,
    };
  }

  #move(delta: number): boolean {
    const { entries } = this.#history;
    const index = this.#history.index + delta;
    const entry = entries[index];

    if (!entry) return false;

    this.#history = { entries, index };
    this.#notify(entry.url);

    const { urlService } = this.#router;

    // A move between entries of the current state starts no transition.
    if (!this.#running && urlService?.match(urlService.parts()))
      this.#settled = this.#history;

    return true;
  }

  #notify(url: string): void {
    // As core: a listener removed mid-notify isn't called, and one added waits for the next change.
    this.#listeners.forEach((listener) => listener({ url }));
  }
}

/**
 * What {@link memoryHistoryLocationPlugin} returns.
 *
 * @experimental
 */
export interface MemoryHistoryLocation extends InstalledLocation {
  /** The location, with its history and moves. */
  service: MemoryHistoryLocationService;
}

/**
 * The memory location with a history, for an app whose host keeps none, such
 * as a native one. Install `urlRulesPlugin` with it. `service.back()` is the
 * host's Back: it goes to the previous entry, never to the parent state, and
 * returns `false` when there is none.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { memoryHistoryLocationPlugin } from 'ui-router-runtime/location/memory-history';
 * import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
 *
 * const router = new UIRouter();
 * const { service } = router.plugin(memoryHistoryLocationPlugin, {
 *   history: { entries: [{ url: '/stars' }, { url: '/stars/sol' }], index: 1 },
 * });
 * router.plugin(urlRulesPlugin);
 *
 * export const onBackPress = (): boolean => service.back();
 * export const save = (): string => JSON.stringify(service.history);
 * ```
 *
 * @experimental
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function memoryHistoryLocationPlugin(
  router: UIRouter,
  options: MemoryHistoryLocationOptions = {},
): MemoryHistoryLocation {
  const service = new MemoryHistoryLocationService(router, options.history);

  return {
    ...installBrowserLocation(
      router,
      'vanilla.memoryHistoryLocation',
      service,
      new MemoryLocationConfig(options.html5Mode, options.baseHref),
    ),
    service,
  };
}
