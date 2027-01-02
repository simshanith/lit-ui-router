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
import { isString } from './params.ts';
import { RejectType } from './rejection.ts';
import type { UIRouter } from './router.ts';
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';
import type {
  InstalledLocation,
  LocationServices,
  UrlChangeEvent,
} from './url-service.ts';
import { splitUrl, type UrlParts } from '@repo/router-url/url-parts';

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
   * Back should go through. Empty by default, and when it isn't a valid
   * history, such as a damaged save.
   */
  history?: MemoryHistory | undefined;
}

const EMPTY: MemoryHistory = { entries: [], index: -1 };

// Ahead of every other hook.
const FIRST = { priority: 1e5 };

const copy = ({ entries, index }: MemoryHistory): MemoryHistory => ({
  entries: entries.map(({ url }) => ({ url })),
  index,
});

// Immutable, so putting a refused navigation back is one assignment.
const written = (
  { entries, index }: MemoryHistory,
  url: string,
  replace: boolean,
): MemoryHistory => {
  const at = replace ? Math.max(index, 0) : index + 1;

  return {
    entries: [
      ...entries.slice(0, at),
      { url },
      ...(replace ? entries.slice(at + 1) : []),
    ],
    index: at,
  };
};

// A save is the app's JSON, whatever its type says; one bad part drops it all.
const isValid = (history?: Partial<MemoryHistory> | null): boolean =>
  Array.isArray(history?.entries) &&
  // SAFETY: each is still unchecked, so any part of it may be missing.
  (history.entries as (Partial<MemoryHistoryEntry> | null)[]).every((entry) =>
    isString(entry?.url),
  ) &&
  Number.isInteger(history.index) &&
  !!history.entries[history.index!];

/**
 * A memory location with a history: writes push or replace an entry, and
 * `back()` and `forward()` move between entries as a browser's buttons do.
 *
 * @experimental
 */
export class MemoryHistoryLocationService implements LocationServices {
  readonly #listeners: ((event: UrlChangeEvent) => void)[] = [];
  readonly #stopTracking: readonly (() => void)[];
  #history: MemoryHistory;
  // The history as of the last successful transition.
  #settled: MemoryHistory;
  // The transitions that can still succeed: those in onBefore hooks, and the router's current one.
  readonly #live: () => Transition[];
  // Each transition a url change led to, redirects included, with the history it goes to.
  readonly #targets = new WeakMap<
    Transition,
    MemoryHistory | null | undefined
  >();
  // While listeners are told of a url change: whether none of them started a transition yet.
  #idle?: boolean | undefined;

  constructor(router: UIRouter, history?: MemoryHistory) {
    this.#history = this.#settled = isValid(history) ? copy(history!) : EMPTY;
    brandLocation(this);

    const { globals, transitionService } = router;
    const waiting = new Set<Transition>();

    this.#live = () =>
      [...waiting, globals.transition].filter((transition) => !!transition);

    this.#stopTracking = [
      // Not onCreate: `lazyLoad()` creates a transition it never runs. Ahead of every other hook, so in the same turn.
      transitionService.onBefore(
        {},
        (transition): undefined => {
          const from = transition.redirectedFrom();

          // A url rule that returns a state starts one without the source.
          const isUrl =
            transition.options().source === 'url' || this.#idle !== undefined;

          this.#idle &&= false;

          // The one already going there carries on, to the entry of the newest move.
          if (isUrl && transition._ignoredReason() === 'SameAsPending')
            // SAFETY: that reason means there is one.
            this.#targets.set(globals.transition!, this.#history);

          this.#targets.set(
            transition,
            isUrl ? this.#history : from && this.#targets.get(from),
          );

          const started = () => {
            waiting.delete(transition);
          };

          waiting.add(transition);
          transition.onStart({}, started, FIRST);
          transition.promise.then(started, started);
        },
        FIRST,
      ),

      // Ahead of the url-writing hook (9999): a newer refused navigation may have put the history back.
      transitionService.onSuccess(
        {},
        (transition) => {
          this.#history = this.#targets.get(transition) ?? this.#history;
        },
        { priority: 10001 },
      ),
      transitionService.onSuccess(
        {},
        () => {
          this.#settled = this.#history;
        },
        // Right after it.
        { priority: 9998 },
      ),
    ];
  }

  /** A copy of the entries and the current index, as plain data to save. */
  get history(): MemoryHistory {
    return copy(this.#history);
  }

  /**
   * Whether {@link back} would take a press: there is an earlier entry, or a
   * move to the first one is still waiting on its transition.
   */
  get canGoBack(): boolean {
    return (
      this.#history.index > 0 ||
      (this.#settled.index > 0 && this.#live().length > 0)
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
      this.#history = written(this.#history, newUrl, replace);

      // One that started no transition stands; otherwise the running one settles it.
      if (this.#notify(newUrl) && !this.#live().length)
        this.#settled = this.#history;
    }

    return buildUrl(this);
  }

  /**
   * Moves to the previous entry, as Back does, and syncs it. Returns `false`
   * when there is none, which leaves the press to the host. A move to an
   * entry of the current state aborts every transition in flight.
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
   * index, so a refused Back leaves `[A, B]` at `B`. A move or a pushed url
   * that redirects to the current state counts as done, as on push-state: it
   * keeps its entry, with the router's url, so repeated Backs still run out. Notifies no
   * listener. While a newer transition runs, it does nothing: that one
   * settles the history.
   */
  rollback(url: string, transition: Transition): true {
    if (
      transition._ignoredReason() !== 'SameAsPending' &&
      !this.#live().some(({ $id }) => $id > transition.$id)
    ) {
      const target = this.#targets.get(transition);

      if (target && transition.error()?.type === RejectType.IGNORED)
        this.#settled = written(target, url, true);

      this.#history = this.#settled;
    }

    return true;
  }

  /** The url's path, without the query or hash. */
  path(): string {
    return this.#parts().path;
  }

  /** The url's query parameters, values left encoded. */
  search(): RawParams {
    return searchValues(this.#parts().search.slice(1));
  }

  /** The url's hash, without `#`. */
  hash(): string {
    return this.#parts().hash.slice(1);
  }

  /** Listens for url changes; returns the deregister function. */
  onChange(callback: (event: UrlChangeEvent) => void): () => void {
    return addListener(this.#listeners, callback);
  }

  /** Drops the listeners without calling them, and stops watching transitions. */
  dispose(): void {
    // Emptied in place, so a notify in progress stops.
    this.#listeners.length = 0;

    for (const stop of this.#stopTracking) stop();
  }

  #parts(): UrlParts {
    return splitUrl(this.#history.entries[this.#history.index]?.url ?? '');
  }

  #move(delta: number): boolean {
    const { entries, index } = this.#history;
    const entry = entries[index + delta];

    if (!entry) return false;

    this.#history = { entries, index: index + delta };

    const older = this.#live();
    const isIdle = this.#notify(entry.url);

    // Back wins over every older navigation, but not over the one its own url rule starts.
    for (const transition of older)
      if (this.#targets.get(transition) !== this.#history) transition.abort();

    if (isIdle) this.#settled = this.#history;

    return true;
  }

  // Returns whether the change started no transition: the current state's url, or no state's.
  #notify(url: string): boolean {
    const outer = this.#idle;
    this.#idle = true;

    try {
      // As core: a listener removed mid-notify isn't called, and one added waits for the next change.
      this.#listeners.forEach((listener) => listener({ url }));

      return this.#idle;
    } finally {
      // Also after a listener throws. A rule's own url change counts for the one it answers.
      this.#idle = outer && this.#idle;
    }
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
