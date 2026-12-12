/**
 * Browser Navigation API location plugin for the modular runtime (#2636,
 * #2505). Installing `navigationLocationPlugin` is the only way this module
 * enters a bundle.
 *
 * @internal
 * @module
 */

import {
  BrowserLocationConfig,
  composeBrowserUrl,
  readBrowserUrl,
} from './browser-location.ts';
import type {
  BrowserDocument,
  BrowserHistory,
  BrowserLocation,
  BrowserWindow,
} from './browser-location.ts';
import { addListener } from './globals.ts';
import { buildUrl, searchValues } from './location-utils.ts';
import { pushStateLocationPlugin } from './push-state-location.ts';
import { RejectType } from './rejection.ts';
import type { UIRouter } from './router.ts';
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';
import { installLocation } from './url-service.ts';
import type {
  LocationConfig,
  LocationPlugin,
  LocationServices,
  UrlChangeEvent,
} from './url-service.ts';
import { splitUrl } from '@repo/router-url/url-parts';

/** Navigation kind reported by the Navigation API. */
export type BrowserNavigationType = 'reload' | 'push' | 'replace' | 'traverse';

/** Minimal `AbortSignal` members read on an intercepted `navigate` event. */
export interface BrowserAbortSignal {
  /** Whether the navigation has been aborted. */
  readonly aborted: boolean;
  /** Subscribes to the signal's `abort` event. */
  addEventListener(
    type: 'abort',
    listener: () => void,
    options?: { once?: boolean },
  ): void;
}

/** Minimal `NavigationHistoryEntry` members read by {@link NavigationLocationService}. */
export interface BrowserNavigationHistoryEntry {
  /** Stable key identifying this entry in session history. */
  readonly key: string;
  /** Entry URL, or `null` when unavailable. */
  readonly url: string | null;
}

/** Minimal `NavigationDestination` members exposed on a `navigate` event. */
export interface BrowserNavigationDestination {
  /** The destination URL string. */
  readonly url: string;
  /** The destination entry key, or `null` for new entries. */
  readonly key: string | null;
  /** The destination entry id, or `null` for new entries. */
  readonly id: string | null;
  /** The destination entry index, or `-1` for new entries. */
  readonly index: number;
  /** Whether the navigation stays in the same document. */
  readonly sameDocument: boolean;
  /** Returns the serialized state associated with the destination. */
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- opaque Navigation API state value
  getState(): unknown;
}

/** Options accepted by `NavigateEvent.intercept()`. */
export interface BrowserNavigationInterceptOptions {
  /** Async handler governing `navigation.transition.finished`, focus reset, and scroll restoration. */
  handler?: () => Promise<void>;
  /** Whether the browser resets focus after the transition or leaves it to the app. */
  focusReset?: 'after-transition' | 'manual';
  /** Whether the browser restores scroll after the transition or leaves it to the app. */
  scroll?: 'after-transition' | 'manual';
}

/** Options accepted by `navigation.traverseTo()`. */
export interface BrowserNavigationOptions {
  /** Opaque metadata surfaced on the resulting `navigate` event's `info`. */
  info?: unknown;
}

/** Options accepted by `navigation.navigate()`. */
export interface BrowserNavigationNavigateOptions extends BrowserNavigationOptions {
  /** Opaque state stored on the resulting history entry. */
  state?: unknown;
  /** Whether to push a new entry or replace the current one. */
  history?: 'auto' | 'push' | 'replace';
}

/** Result returned by `navigation.navigate()` and `navigation.traverseTo()`. */
export interface BrowserNavigationResult {
  /** Settles once the navigation commits to `navigation.currentEntry`. */
  readonly committed?: Promise<BrowserNavigationHistoryEntry>;
  /** Settles once any intercept handlers finish. */
  readonly finished?: Promise<BrowserNavigationHistoryEntry>;
}

/** Minimal `NavigateEvent` members read and invoked by {@link NavigationLocationService}. */
export interface BrowserNavigateEvent {
  /** The navigation kind (`push`, `replace`, `reload`, or `traverse`). */
  readonly navigationType: BrowserNavigationType;
  /** Whether `intercept()` is permitted on this event. */
  readonly canIntercept: boolean;
  /** Whether an earlier listener called `preventDefault()`. */
  readonly defaultPrevented: boolean;
  /** Opaque metadata passed via `navigate()` / `traverseTo()` options. */
  readonly info?: unknown;
  /** Abort signal that fires if this navigation is superseded or cancelled. */
  readonly signal: BrowserAbortSignal;
  /** The destination metadata, when supplied by the Navigation API. */
  readonly destination?: BrowserNavigationDestination;
  /** Turns the navigation into a same-document navigation. */
  intercept(options?: BrowserNavigationInterceptOptions): void;
  /** Triggers browser scroll restoration manually. */
  scroll(): void;
}

/** Minimal `NavigationCurrentEntryChangeEvent` members read by {@link NavigationLocationService}. */
export interface BrowserNavigationCurrentEntryChangeEvent extends UrlChangeEvent {
  /** The navigation kind that produced this entry change, or `null`. */
  readonly navigationType: BrowserNavigationType | null;
  /** The history entry navigated away from. */
  readonly from: BrowserNavigationHistoryEntry;
}

/** Minimal `window.navigation` members driven by {@link NavigationLocationService}. */
export interface BrowserNavigation {
  /** The active session history entry, or `null`. */
  readonly currentEntry: BrowserNavigationHistoryEntry | null;
  /** Navigates to `url` using the Navigation API. */
  navigate(
    url: string,
    options?: BrowserNavigationNavigateOptions,
  ): BrowserNavigationResult;
  /** Traverses session history to the entry identified by `key`. */
  traverseTo(
    key: string,
    options?: BrowserNavigationOptions,
  ): BrowserNavigationResult;
  /** Subscribes to `navigate` events. */
  addEventListener(
    type: 'navigate',
    listener: (event: BrowserNavigateEvent) => void,
    options?: boolean,
  ): void;
  /** Subscribes to `currententrychange` events. */
  addEventListener(
    type: 'currententrychange',
    listener: (event: BrowserNavigationCurrentEntryChangeEvent) => void,
    options?: boolean,
  ): void;
  /** Unsubscribes from `navigate` events. */
  removeEventListener(
    type: 'navigate',
    listener: (event: BrowserNavigateEvent) => void,
    options?: boolean,
  ): void;
  /** Unsubscribes from `currententrychange` events. */
  removeEventListener(
    type: 'currententrychange',
    listener: (event: BrowserNavigationCurrentEntryChangeEvent) => void,
    options?: boolean,
  ): void;
}

/** The `window` members {@link navigationLocationPlugin} uses, including optional fallback History API members. */
export interface BrowserNavigationWindow {
  /** The window's location object. */
  readonly location: BrowserLocation;
  /** The window's Navigation API object, when supported by the host. */
  readonly navigation?: BrowserNavigation;
  /** The window's document, when present. */
  readonly document?: BrowserDocument;
  /** The window's History API object, used only when falling back to `pushStateLocationPlugin`. */
  readonly history?: BrowserHistory;
  /** Subscribes to `popstate` events, used only when falling back to `pushStateLocationPlugin`. */
  addEventListener?(
    type: 'popstate',
    listener: (event: UrlChangeEvent) => void,
    options?: boolean,
  ): void;
  /** Unsubscribes from `popstate` events, used only when falling back to `pushStateLocationPlugin`. */
  removeEventListener?(
    type: 'popstate',
    listener: (event: UrlChangeEvent) => void,
    options?: boolean,
  ): void;
}

/**
 * Shape of the `info` payload {@link NavigationLocationService} passes to
 * `navigation.navigate()` and `navigation.traverseTo()`.
 */
export interface UIRouterNavigateInfo {
  /** The router whose location service started the navigation. */
  uiRouter: UIRouter;
  /** Optional title associated with the navigation. */
  title?: string;
}

/** A `navigate` event whose `info` marks it as started by {@link NavigationLocationService}. */
export interface UIRouterNavigateEvent extends BrowserNavigateEvent {
  /** Metadata identifying the router that started the navigation. */
  readonly info: UIRouterNavigateInfo;
}

/**
 * What a {@link NavigationLocationPluginOptions.interceptTraverse} callback
 * returns: `event.intercept()` options whose `handler` receives the router
 * transition the traversal settled on.
 */
export interface NavigationTraverseInterceptOptions extends Omit<
  BrowserNavigationInterceptOptions,
  'handler'
> {
  /**
   * Runs once the router transition the traversal started, including its
   * redirects, has settled.
   *
   * @param transition - The final transition of that redirect chain, or
   * `undefined` when the traversal's URL started no transition.
   */
  handler?: (transition: Transition | undefined) => void | PromiseLike<void>;
}

/** Fallback plugin factory invoked when the Navigation API is unavailable. */
export type NavigationLocationFallback = (router: UIRouter) => LocationPlugin;

/** Options for {@link navigationLocationPlugin} and {@link NavigationLocationService}. */
export interface NavigationLocationPluginOptions {
  /** Overrides the document's `<base href>` path for this router. */
  baseHref?: string;
  /** Browser window providing `location`, `navigation`, and `document`; defaults to `globalThis`. */
  window?: BrowserNavigationWindow;
  /** Document queried for `<base href>` and layout flushes; defaults to `window.document` or `globalThis.document`. */
  document?: BrowserDocument;
  /** Navigation API object to drive; defaults to `window.navigation` or `globalThis.navigation`. */
  navigation?: BrowserNavigation;
  /**
   * Called for each navigation this service starts, after the router
   * transition has committed. Its return value is handed to
   * `event.intercept()` over a default `focusReset: 'manual'`.
   */
  intercept?: (
    event: UIRouterNavigateEvent,
  ) => BrowserNavigationInterceptOptions;
  /**
   * Intercepts browser-initiated back/forward traversals so scroll restoration
   * waits until the router transition (including redirects) settles. Pass
   * `true` for the defaults, or a callback returning
   * {@link NavigationTraverseInterceptOptions}.
   */
  interceptTraverse?:
    | true
    | ((event: BrowserNavigateEvent) => NavigationTraverseInterceptOptions);
  /**
   * Opts into history-preserving rollback (#2505) through
   * {@link LocationServices.rollback}: when an aborted URL-driven transition
   * rolls the URL back, traverses to the last committed Navigation API entry
   * via `navigation.traverseTo()` instead of replacing the current entry.
   * `IGNORED` and non-URL rejections keep the default replace behavior.
   */
  rollback?: boolean;
  /**
   * Controls behavior when `window.navigation` is unavailable:
   * - Omitted: falls back to `pushStateLocationPlugin` with `baseHref`, `window`, and `document`.
   * - A plugin factory: calls `fallback(router)` and returns its `LocationPlugin`.
   * - `false`: throws an error instead of falling back.
   */
  fallback?: false | NavigationLocationFallback;
}

// Routers currently or previously served by a NavigationLocationService: core-neutral identity check.
const trackedRouters = new WeakSet();

/**
 * Whether a `navigate` event was started by {@link NavigationLocationService},
 * narrowing `event.info` to {@link UIRouterNavigateInfo}.
 */
export function isUIRouterNavigateEvent(
  event?: BrowserNavigateEvent,
): event is UIRouterNavigateEvent {
  const info: unknown = event?.info;

  return (
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- event.info is untyped
    (typeof info === 'object' || typeof info === 'function') &&
    info !== null &&
    'uiRouter' in info &&
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- info.uiRouter is untyped
    typeof info.uiRouter === 'object' &&
    info.uiRouter !== null &&
    trackedRouters.has(info.uiRouter)
  );
}

// Guard leading `//` or `\` (past ASCII tab/LF/CR) so navigation.navigate() stays on this origin.
const composeNavigateUrl = (url: string, baseHref: string): string =>
  url === '' || url === '/'
    ? baseHref
    : composeBrowserUrl(url, baseHref).replace(
        /^(?:[\t\n\r]*[/\\]){2,}[\t\n\r]*/,
        '/',
      );

const defaultNavigationHost = (): Partial<BrowserNavigationWindow> =>
  // SAFETY: in a browser, globalThis is Window, which structurally satisfies Partial<BrowserNavigationWindow>.
  globalThis as Partial<BrowserNavigationWindow>;

const isBrowserWindow = (win: BrowserNavigationWindow): win is BrowserWindow =>
  Boolean(win.history && win.addEventListener && win.removeEventListener);

/**
 * Browser Navigation API location service implementing {@link LocationServices}.
 *
 * Reads `location`, writes through `navigation.navigate()`, listens to
 * `currententrychange` and `navigate`, optionally intercepts back/forward
 * traversals via `interceptTraverse`, and optionally performs
 * history-preserving rollbacks via {@link rollback} (`rollback: true`).
 */
export class NavigationLocationService implements LocationServices {
  readonly #router: UIRouter;
  readonly #location: BrowserLocation;
  readonly #navigation: BrowserNavigation;
  readonly #document: BrowserDocument | undefined;
  readonly #config: LocationConfig;
  readonly #options: NavigationLocationPluginOptions;
  #listeners: ((event: UrlChangeEvent) => void)[] = [];
  #inEntryChangeListener = false;
  #lastGoodKey: string | null = null;
  #pendingUndoKey: string | null = null;
  #stopTracking: (() => void) | undefined;
  #disposed = false;

  readonly #onCurrentEntryChange = (
    event: BrowserNavigationCurrentEntryChangeEvent,
  ): void => {
    const current = this.#navigation.currentEntry;

    // Firefox repeats currententrychange, from the entry it is already on, after an intercepted traversal in an iframe (#1192).
    if (
      event.navigationType === 'traverse'
        ? event.from === current
        : event.from.url === current?.url
    )
      return;

    if (this.#pendingUndoKey !== null) {
      const undoKey = this.#pendingUndoKey;
      this.#pendingUndoKey = null;

      if (event.navigationType === 'traverse' && current?.key === undoKey)
        return;
    }

    // A listener can cause a nested entry change; restore, so the outer sync still reads its own.
    const outer = this.#inEntryChangeListener;
    this.#inEntryChangeListener = event.navigationType === 'traverse';

    try {
      // Live, as core: a listener removed mid-notify isn't called, and one added is.
      // oxlint-disable-next-line unicorn/no-array-for-each -- forEach's fixed bound is core's order
      this.#listeners.forEach((listener) => listener(event));
    } finally {
      this.#inEntryChangeListener = outer;
    }
  };

  readonly #intercept = (event: BrowserNavigateEvent): void => {
    // intercept() throws on an event an earlier listener cancelled.
    if (!event.canIntercept || event.defaultPrevented) return;

    if (!isUIRouterNavigateEvent(event)) {
      this.#interceptTraverse(event);

      return;
    }

    if (event.info.uiRouter !== this.#router) return;

    // Undo traversals stay same-document without running app intercept hooks for a rejected transition.
    if (event.navigationType === 'traverse' && this.#pendingUndoKey !== null) {
      event.intercept({
        focusReset: 'manual',
        handler: () => Promise.resolve(),
      });

      return;
    }

    // Focus stays put, as under pushStateLocationPlugin; the option's own focusReset wins.
    event.intercept({
      focusReset: 'manual',
      ...(this.#options.intercept?.(event) ?? {
        handler: () => Promise.resolve(),
      }),
    });
  };

  /**
   * Creates a new NavigationLocationService.
   *
   * @throws Error if `router`, `location`, or the Navigation API is unavailable.
   */
  constructor(
    router: UIRouter,
    config: LocationConfig,
    options: NavigationLocationPluginOptions = {},
  ) {
    if (!router)
      throw new Error('NavigationLocationService requires a UIRouter instance');

    const host = options.window ?? defaultNavigationHost();
    const location = host.location;

    if (!location)
      throw new Error(
        'NavigationLocationService requires a browser location object',
      );

    const navigation = options.navigation ?? host.navigation;

    if (!navigation)
      throw new Error(
        'NavigationLocationService requires the Navigation API (globalThis.navigation); use pushStateLocationPlugin where it is unavailable',
      );

    this.#router = router;
    this.#location = location;
    this.#navigation = navigation;
    this.#document = options.document ?? host.document;
    this.#config = config;
    this.#options = options;

    trackedRouters.add(router);

    if (options.rollback) {
      this.#lastGoodKey = navigation.currentEntry?.key ?? null;
      // Priority 9998 runs immediately after built-in updateUrl (9999), once the new entry has committed.
      this.#stopTracking = router.transitionService.onSuccess(
        {},
        () => {
          this.#lastGoodKey = this.#navigation.currentEntry?.key ?? null;

          return undefined;
        },
        { priority: 9998 },
      );
    }

    this.#navigation.addEventListener(
      'currententrychange',
      this.#onCurrentEntryChange,
      false,
    );
    this.#navigation.addEventListener('navigate', this.#intercept);
  }

  /** Gets, or sets via `navigation.navigate()` and then gets, the url. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- opaque Navigation API state value
  url(newUrl?: string, replace = true, state?: unknown): string {
    if (newUrl !== undefined && newUrl !== this.#get()) {
      this.#pendingUndoKey = null;
      const fullUrl = composeNavigateUrl(newUrl, this.#config.baseHref());

      const { committed } = this.#navigation.navigate(fullUrl, {
        state: state ?? null,
        info: {
          uiRouter: this.#router,
          title: '',
        } satisfies UIRouterNavigateInfo,
        history: replace ? 'replace' : 'push',
      });

      // A navigation cancelled or superseded before it commits rejects committed with an AbortError.
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- rejection reason is untyped
      void committed?.catch((error: unknown) => {
        if (!(error instanceof Error && error.name === 'AbortError'))
          throw error;
      });
    }

    return buildUrl(this.#get());
  }

  /** The location's path, without base href, query or hash. */
  path(): string {
    return splitUrl(this.#get()).path;
  }

  /** The location's decoded query parameters. */
  search(): RawParams {
    return searchValues(splitUrl(this.#get()).search.slice(1));
  }

  /** The location's hash fragment, without `#`. */
  hash(): string {
    return splitUrl(this.#get()).hash.slice(1);
  }

  /** Listens for location changes; returns the deregister function. */
  onChange(callback: (event: UrlChangeEvent) => void): () => void {
    return addListener(this.#listeners, callback);
  }

  /**
   * Rolls back an aborted URL-driven transition by traversing back to the last
   * committed Navigation API entry when `rollback: true` is enabled, returning
   * `true` to skip `UrlService`'s default replace write. Returns `false` for
   * `IGNORED` or non-URL transitions, or when rollback is disabled.
   */
  rollback(url: string, transition: Transition): boolean {
    if (
      !this.#options.rollback ||
      transition.error()?.type !== RejectType.ABORTED ||
      transition.originalTransition().options().source !== 'url'
    )
      return false;

    const targetKey = this.#lastGoodKey;

    if (!targetKey || targetKey === this.#navigation.currentEntry?.key)
      return false;

    this.#pendingUndoKey = targetKey;

    let committed: Promise<BrowserNavigationHistoryEntry> | undefined;

    try {
      ({ committed } = this.#navigation.traverseTo(targetKey, {
        info: { uiRouter: this.#router } satisfies UIRouterNavigateInfo,
      }));
    } catch {
      this.#pendingUndoKey = null;

      return false;
    }

    // AbortError means a newer navigation superseded the undo; any other failure falls back to replace.
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- rejection reason is untyped
    void committed?.catch((error: unknown) => {
      if (this.#pendingUndoKey === targetKey) this.#pendingUndoKey = null;

      if (
        !this.#disposed &&
        !(error instanceof Error && error.name === 'AbortError')
      )
        this.url(url, true);
    });

    return true;
  }

  /** Removes Navigation API listeners and rollback tracking hooks. */
  dispose(): void {
    this.#disposed = true;
    this.#listeners = [];
    this.#pendingUndoKey = null;
    this.#stopTracking?.();
    this.#stopTracking = undefined;
    this.#navigation.removeEventListener(
      'currententrychange',
      this.#onCurrentEntryChange,
      false,
    );
    this.#navigation.removeEventListener('navigate', this.#intercept);
  }

  #get(): string {
    return readBrowserUrl(this.#location, this.#config.baseHref());
  }

  #interceptTraverse(event: BrowserNavigateEvent): void {
    const option = this.#options.interceptTraverse;

    if (!option || event.navigationType !== 'traverse') return;

    const { handler, ...options } = option === true ? {} : option(event);
    // currententrychange runs the URL sync before the handler, so the transition is created by then.
    let transition: Transition | undefined;

    const stopWatching = this.#router.transitionService.onCreate(
      {},
      (created) => {
        // Only the traversal's URL sync starts the chain; a redirect or app go() in the navigate window must not (#2491).
        if (
          transition
            ? created.originalTransition() === transition.originalTransition()
            : this.#inEntryChangeListener
        )
          transition = created;
      },
    );

    // The aborting navigation's currententrychange fires before a microtask would, so the watcher goes synchronously.
    const aborted = new Promise<void>((resolve) =>
      event.signal.addEventListener(
        'abort',
        () => {
          stopWatching();
          resolve();
        },
        { once: true },
      ),
    );

    const settle = async (): Promise<void> => {
      // A redirect replaces the awaited transition before its promise settles.
      for (let awaited = transition; awaited && !event.signal.aborted;) {
        await Promise.race([awaited.promise.catch(() => undefined), aborted]);
        awaited = awaited === transition ? undefined : transition;
      }

      stopWatching();

      if (!event.signal.aborted) {
        await handler?.(transition);
        // Firefox, and WebKit in an iframe, restore scroll against the last layout, so the restored view must be laid out (#1193, #1194).
        // oxlint-disable-next-line typescript/no-meaningless-void-operator -- the read forces that layout
        void this.#document?.documentElement?.scrollHeight;
      }
    };

    // Firefox reruns a pending handler of an intercepted traversal in an iframe (#1192).
    let settled: Promise<void> | undefined;

    try {
      event.intercept({
        focusReset: 'manual',
        ...options,
        handler: () => (settled ??= settle()),
      });
    } catch (error) {
      stopWatching();
      throw error;
    }
  }
}

const fallbackPlugin = (
  router: UIRouter,
  options: NavigationLocationPluginOptions,
): LocationPlugin => {
  if (options.fallback === false)
    throw new Error(
      'navigationLocationPlugin requires the Navigation API (globalThis.navigation); omit fallback: false or use pushStateLocationPlugin where it is unavailable',
    );

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- fallback accepts a plugin factory function or false
  if (typeof options.fallback === 'function') return options.fallback(router);

  if (options.window && !isBrowserWindow(options.window))
    throw new Error(
      'navigationLocationPlugin fallback to pushStateLocationPlugin requires a browser window with location, history, and popstate events',
    );

  return pushStateLocationPlugin(router, {
    baseHref: options.baseHref,
    window: options.window,
    document: options.document,
  });
};

/**
 * Browser Navigation API location plugin with `<base href>` support,
 * `intercept` / `interceptTraverse` hooks, opt-in history-preserving
 * `rollback` (#2505), and automatic fallback to `pushStateLocationPlugin`
 * when `window.navigation` is unavailable.
 *
 * @example
 * ```ts nocheck
 * router.plugin(navigationLocationPlugin, {
 *   interceptTraverse: true,
 *   rollback: true,
 * });
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function navigationLocationPlugin(
  router: UIRouter,
  options: NavigationLocationPluginOptions = {},
): LocationPlugin {
  const host = options.window ?? defaultNavigationHost();
  const navigation = options.navigation ?? host.navigation;

  if (!navigation) return fallbackPlugin(router, options);

  const { location } = host;

  if (!location)
    throw new Error(
      'navigationLocationPlugin requires a browser location object',
    );

  const doc = options.document ?? host.document;

  const config = new BrowserLocationConfig(true, {
    baseHref: options.baseHref,
    location,
    document: doc,
  });

  const service = new NavigationLocationService(router, config, {
    ...options,
    window: { location, document: doc, navigation },
    document: doc,
    navigation,
  });

  try {
    return installLocation(
      router,
      'vanilla.navigationLocation',
      service,
      config,
    );
  } catch (error) {
    service.dispose();
    throw error;
  }
}
