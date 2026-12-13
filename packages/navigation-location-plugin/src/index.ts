import type {
  HistoryLike,
  LocationConfig,
  LocationLike,
  LocationPlugin,
  LocationServices,
  Transition,
  UIRouter,
} from '@uirouter/core';

import { BrowserLocationConfig } from './browser-location-config.js';
import { composeNavigateUrl } from './compose-navigate-url.js';
import { firstTransition } from './first-transition.js';
import {
  getParams,
  parseUrl,
  type QueryValues,
  splitHash,
  splitQuery,
  stripLastPathElement,
} from './url-parts.js';

const CURRENT_ENTRY_CHANGE_EVENT = 'currententrychange';

const NAVIGATE_EVENT = 'navigate';

const globalRoot = globalThis;

// Routers a NavigationLocationService serves, so the plugin knows its own navigations without a core class (#2667).
const served = new WeakSet();

// Services mid-dispose, so a listener that disposes again returns; module-private so subclasses keep the names.
const disposing = new WeakSet<NavigationLocationService>();

/** What a url change listener receives: the entry change, the url {@link NavigationLocationService.url} set, or nothing on dispose. */
export type UrlChangeEvent =
  | NavigationCurrentEntryChangeEvent
  | {
      /** The url {@link NavigationLocationService.url} set. */
      url: string;
    }
  | undefined;

export type { QueryValues } from './url-parts.js';

type UrlChangeListener = (event?: UrlChangeEvent) => void;

/**
 * Shape of the `info` payload this plugin passes to `navigation.navigate()`,
 * and the type of {@link UIRouterNavigateEvent.info}.
 *
 * {@link isUIRouterNavigateEvent} checks for it to recognize the plugin's own
 * navigations; read `uiRouter` off a narrowed event to reach the router that
 * started it.
 */
export interface UIRouterNavigateInfo extends Record<
  string | number | symbol,
  unknown
> {
  /** The router whose location service started the navigation. */
  uiRouter: UIRouter;
}

/** A `navigate` event whose `info` marks it as started by this plugin. */
export interface UIRouterNavigateEvent extends NavigateEvent {
  info: UIRouterNavigateInfo;
}

/**
 * Whether a `navigate` event was started by this plugin, as opposed to a link
 * or script.
 *
 * Use it in a `navigate` listener that observes navigations to read the router
 * off `event.info`. The service intercepts these events itself; extra work on
 * them goes through {@link NavigationLocationPluginOptions.intercept}.
 */
export function isUIRouterNavigateEvent(
  event?: NavigateEvent,
): event is UIRouterNavigateEvent {
  const info: unknown = event?.info;

  return (
    (typeof info === 'object' || typeof info === 'function') &&
    info !== null &&
    'uiRouter' in info &&
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- WeakSet.has needs an object
    typeof info.uiRouter === 'object' &&
    info.uiRouter !== null &&
    served.has(info.uiRouter)
  );
}

/**
 * What a {@link NavigationLocationPluginOptions.interceptTraverse} function
 * returns: `event.intercept()` options whose `handler` receives the router
 * transition the traversal settled on.
 */
export interface NavigationTraverseInterceptOptions extends Omit<
  NavigationInterceptOptions,
  'handler'
> {
  /**
   * Runs once the router transition the traversal started, including its
   * redirects, has settled.
   *
   * @param transition - The last transition of that redirect chain, or
   * `undefined` when the traversal's URL started no transition.
   */
  handler?: (transition: Transition | undefined) => void | PromiseLike<void>;
}

/** Options for {@link navigationLocationPlugin}. */
export interface NavigationLocationPluginOptions {
  /**
   * Called for each navigation the service itself starts, after the router
   * transition has committed.
   *
   * What it returns is handed to `event.intercept()`: `handler` decides what
   * `navigation.transition.finished` waits on and when the browser runs focus
   * reset and scroll restoration, and `focusReset` and `scroll` pass through.
   * The router is available as `event.info.uiRouter`.
   *
   * `focusReset` defaults to `'manual'`, so focus stays where it was, as under
   * `pushStateLocationPlugin`. Return `focusReset: 'after-transition'` to have
   * the browser move focus to `<body>` after each navigation instead.
   *
   * Absent, the service intercepts with an immediately resolving handler.
   *
   * @example
   * ```ts
   * import type { UIRouter } from '@uirouter/core';
   * import {
   *   navigationLocationPlugin,
   *   type NavigationLocationPluginOptions,
   * } from 'ui-router-navigation-location-plugin';
   *
   * declare const router: UIRouter;
   *
   * router.plugin(navigationLocationPlugin, {
   *   intercept: (event) => ({
   *     async handler() {
   *       // view transitions, analytics, progress UI
   *     },
   *   }),
   * } satisfies NavigationLocationPluginOptions);
   * ```
   */
  intercept?: (event: UIRouterNavigateEvent) => NavigationInterceptOptions;

  /**
   * Intercepts back/forward traversals of this document, so the browser
   * restores scroll, and resets focus if asked to, once the router transition
   * the traversal starts has settled.
   *
   * Absent, the service leaves traversals alone and the browser restores
   * their scroll position straight away, before the router transition the
   * traversal starts has run. Passed, the service intercepts each `traverse`
   * navigation it can intercept, other than one this plugin started itself,
   * with a handler that waits for that router transition, including its
   * redirects, to settle. A superseding navigation ends the wait.
   *
   * Pass `true` for the defaults, or a function whose return value is handed
   * to `event.intercept()`. The function runs at `navigate` time, before the
   * router transition exists, so `focusReset` and `scroll` are fixed before
   * the destination state is known. Its `handler` runs after the router
   * transition settles and receives it, so it can read the destination
   * state's `data`; return `scroll: 'manual'` and call `event.scroll()` from
   * the handler to restore scroll only for the states that want it. The
   * service forces a layout once the handler settles, so the browser restores
   * scroll against the rendered view. `focusReset` and `scroll` pass through;
   * `focusReset` defaults to `'manual'`, as for {@link intercept}.
   *
   * @example
   * ```ts
   * import type { UIRouter } from '@uirouter/core';
   * import {
   *   navigationLocationPlugin,
   *   type NavigationLocationPluginOptions,
   * } from 'ui-router-navigation-location-plugin';
   *
   * declare const router: UIRouter;
   *
   * router.plugin(navigationLocationPlugin, {
   *   interceptTraverse: (event) => ({
   *     scroll: 'manual',
   *     async handler(transition) {
   *       if (!transition?.to().data?.keepScroll) {
   *         await new Promise(requestAnimationFrame);
   *         event.scroll();
   *       }
   *     },
   *   }),
   * } satisfies NavigationLocationPluginOptions);
   * ```
   */
  interceptTraverse?:
    | true
    | ((event: NavigateEvent) => NavigationTraverseInterceptOptions);
}

/**
 * Location service implementation using the Navigation API.
 *
 * Uses the browser's Navigation API for URL management instead of the
 * History API, providing better integration with browser navigation.
 *
 * The service intercepts the navigations it starts, so a router transition
 * commits as a same-document navigation instead of loading the document
 * afresh. An application's extra work on those navigations — view
 * transitions, analytics, progress UI — goes through the
 * {@link NavigationLocationPluginOptions.intercept | intercept} option.
 *
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Navigation_API
 */
export class NavigationLocationService implements LocationServices {
  /** Whether {@link url} notifies listeners itself after setting the url; the `currententrychange` listener does instead. */
  fireAfterUpdate: boolean = false;

  private readonly _listeners: UrlChangeListener[] = [];

  /** The browser's `location`, which the service reads the current url from. */
  _location: LocationLike = globalRoot.location;

  /** The browser's `history`, as core's location services carry it. */
  _history: HistoryLike = globalRoot.history;

  /** Calls every url change listener with the event, a {@link UrlChangeEvent}. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's BaseLocationServices types the event any
  _listener = (event: any): void => {
    // oxlint-disable-next-line unicorn/no-array-for-each -- forEach's fixed bound is core's order
    // SAFETY: the service calls _listener only with a UrlChangeEvent; core types it any.
    this._listeners.forEach((listener) => listener(event as UrlChangeEvent));
  };

  /** @internal */
  _config: LocationConfig;

  private readonly _router: UIRouter;

  private readonly _options: NavigationLocationPluginOptions;

  private _inEntryChangeListener = false;

  /**
   * Creates a new NavigationLocationService instance.
   * @param router - The UIRouter instance (required despite optional type signature)
   * @param options - How the service intercepts its own navigations
   * @throws Error if router is not provided
   * @throws Error if the Navigation API is unavailable
   */
  constructor(
    router?: UIRouter,
    options: NavigationLocationPluginOptions = {},
  ) {
    if (!router) {
      throw new Error('NavigationLocationService requires a UIRouter instance');
    }

    if (!this._navigation()) {
      throw new Error(
        'NavigationLocationService requires the Navigation API (globalThis.navigation); use pushStateLocationPlugin where it is unavailable',
      );
    }

    this._router = router;
    served.add(router);
    this._options = options;
    this._config = router.urlService.config;
    this._navigation().addEventListener(
      CURRENT_ENTRY_CHANGE_EVENT,
      this._onCurrentEntryChange,
      false,
    );
    this._navigation().addEventListener(NAVIGATE_EVENT, this._intercept);
  }

  // An entry change that keeps the URL never fires popstate, so it leaves the router alone; traversals always sync.
  private readonly _onCurrentEntryChange = (
    event: NavigationCurrentEntryChangeEvent,
  ): void => {
    const current = this._navigation().currentEntry;

    // Firefox repeats currententrychange, from the entry it is already on, after an intercepted traversal in an iframe (#1192).
    if (
      event.navigationType === 'traverse'
        ? event.from === current
        : event.from.url === current?.url
    ) {
      return;
    }

    // A listener can cause a nested entry change; restore, so the outer sync still reads its own.
    const outer = this._inEntryChangeListener;
    this._inEntryChangeListener = event.navigationType === 'traverse';

    try {
      this._listener(event);
    } finally {
      this._inEntryChangeListener = outer;
    }
  };

  // Keeps this service's own navigations same-document; another router's are not ours.
  private readonly _intercept = (event: NavigateEvent): void => {
    // intercept() throws on an event an earlier listener cancelled.
    if (!event.canIntercept || event.defaultPrevented) {
      return;
    }

    if (!isUIRouterNavigateEvent(event)) {
      this._interceptTraverse(event);

      return;
    }

    if (event.info.uiRouter !== this._router) {
      return;
    }

    // Focus stays put, as under pushStateLocationPlugin; the option's own focusReset wins.
    event.intercept({
      focusReset: 'manual',
      ...(this._options.intercept?.(event) ?? {
        handler: () => Promise.resolve(),
      }),
    });
  };

  private _interceptTraverse(event: NavigateEvent): void {
    const option = this._options.interceptTraverse;

    if (!option || event.navigationType !== 'traverse') {
      return;
    }

    const { handler, ...options } = option === true ? {} : option(event);
    // currententrychange runs the URL sync before the handler, so the transition is created by then.
    let transition: Transition | undefined;

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const stopWatching = this._router.transitionService.onCreate(
      {},
      (created) => {
        // Only the traversal's URL sync starts the chain; a redirect or app go() in the navigate window must not (#2491).
        if (
          transition
            ? firstTransition(created) === firstTransition(transition)
            : this._inEntryChangeListener
        ) {
          transition = created;
        }
      },
    ) as () => void;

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
        void globalRoot.document.documentElement.scrollHeight;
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

  /**
   * The Navigation API object this service drives.
   *
   * Single seam for every `navigation` touch point. Override in a subclass to
   * substitute a stub — tests get to assert against the calls this service
   * makes without booting a browser to spy on a global.
   *
   * @example
   * ```ts
   * import { NavigationLocationService } from 'ui-router-navigation-location-plugin';
   *
   * class StubbedNavigationLocationService extends NavigationLocationService {
   *   stub!: Navigation;
   *
   *   protected override _navigation(): Navigation {
   *     return this.stub;
   *   }
   * }
   * ```
   */
  protected _navigation(): Navigation {
    return globalRoot.navigation;
  }

  /**
   * Gets the base prefix without:
   * - trailing slash
   * - trailing filename
   * - protocol and hostname
   *
   * If <base href='/base/'>, this returns '/base'.
   * If <base href='/foo/base/'>, this returns '/foo/base'.
   * If <base href='/base/index.html'>, this returns '/base'.
   * If <base href='http://localhost:8080/base/index.html'>, this returns '/base'.
   * If <base href='/base'>, this returns ''.
   * If <base href='http://localhost:8080'>, this returns ''.
   * If <base href='http://localhost:8080/'>, this returns ''.
   *
   * See: https://html.spec.whatwg.org/dev/semantics.html#the-base-element
   */
  private _getBasePrefix() {
    return stripLastPathElement(this._config.baseHref());
  }

  /**
   * Gets the current URL path, query, and hash relative to the base href.
   * @returns The current URL string (e.g., '/path?query=value#hash')
   * @internal
   */
  protected _get(): string {
    let { pathname, hash, search } = this._location;
    search = splitQuery(search)[1]; // strip ? if found
    hash = splitHash(hash)[1]; // strip # if found

    const basePrefix = this._getBasePrefix();
    const exactBaseHrefMatch = pathname === this._config.baseHref();
    const startsWithBase = pathname.startsWith(basePrefix);
    pathname = exactBaseHrefMatch
      ? '/'
      : startsWithBase
        ? pathname.substring(basePrefix.length)
        : pathname;

    return pathname + (search ? '?' + search : '') + (hash ? '#' + hash : '');
  }

  /**
   * Sets the URL using the Navigation API's navigate method.
   * @param state - State object to associate with the navigation entry
   * @param title - Title for the navigation (passed via info)
   * @param url - The URL path to navigate to
   * @param replace - If true, replaces current entry instead of pushing
   * @internal
   */
  protected _set(
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- opaque history state, forwarded to navigate() which types it unknown
    state: unknown,
    title: string | null,
    url: string,
    replace: boolean,
  ): void {
    const fullUrl = composeNavigateUrl(url, this._config.baseHref());

    const { committed } = this._navigation().navigate(fullUrl, {
      state,
      info: {
        uiRouter: this._router,
        title,
      } satisfies UIRouterNavigateInfo,
      history: replace ? 'replace' : 'push',
    });

    // A navigation cancelled or superseded before it commits rejects committed with an AbortError, which nothing else awaits.
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection reason is untyped; only its name is read
    void committed?.catch((error: unknown) => {
      if (!(error instanceof Error && error.name === 'AbortError')) throw error;
    });
  }

  /** The url's hash, without the `#`: a string. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's BaseLocationServices types it any
  hash = (): any => parseUrl(this._get()).hash;

  /** The url's path: a string. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's BaseLocationServices types it any
  path = (): any => parseUrl(this._get()).path;

  /** The url's query parameters, values left encoded: {@link QueryValues}. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's BaseLocationServices types it any
  search = (): any => getParams(parseUrl(this._get()).search);

  /**
   * Gets the current url, or sets it first and then gets it.
   * @param url - The url to set; omitted, the url is only read
   * @param replace - Whether to replace the current history entry instead of pushing one
   */
  url(url?: string, replace = true): string {
    if (url !== undefined && url !== this._get()) {
      this._set(null, null, url, replace);

      if (this.fireAfterUpdate) {
        // oxlint-disable-next-line unicorn/no-array-for-each -- forEach's fixed bound is core's order
        this._listeners.forEach((listener) => listener({ url }));
      }
    }

    // Core's buildUrl: the url rebuilt from the members, so an override reads as urlService.parts() does.
    // SAFETY: the members return these types, and an override must keep them; core types them any. Core reads them in this order.
    const [path, search, hash] = [this.path(), this.search(), this.hash()] as [
      string,
      QueryValues,
      string,
    ];

    const query = Object.entries(search)
      .flatMap(([key, value]) =>
        (Array.isArray(value) ? value : [value]).map(
          (each) => `${key}=${each}`,
        ),
      )
      .join('&');

    return path + (query ? `?${query}` : '') + (hash ? `#${hash}` : '');
  }

  /**
   * Registers a listener for url changes.
   * @returns a function that removes the listener and returns the remaining ones, as core's does
   */
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- core's BaseLocationServices returns Function[]
  onChange(callback: EventListener): () => Function[] {
    // SAFETY: core types the listener as a DOM EventListener but calls it with a UrlChangeEvent.
    const listener = callback as UrlChangeListener;
    this._listeners.push(listener);

    return () => removeFrom(this._listeners, listener);
  }

  /**
   * Cleans up the location service: calls and removes its url change listeners, as core's
   * `deregAll` does, and removes its Navigation API listeners.
   * @param _router - The UIRouter instance, unread
   */
  public dispose(_router: UIRouter): void {
    // A listener that disposes again would recurse in core's deregAll.
    if (disposing.has(this)) return;

    disposing.add(this);

    try {
      // Core's deregAll: a throw leaves the thrower and later listeners registered; one added meanwhile stays.
      for (const listener of [...this._listeners]) {
        // oxlint-disable-next-line anti-slop/no-runtime-typeof -- untyped callers can register a non-function, which core skips
        if (typeof listener === 'function') listener();
        removeFrom(this._listeners, listener);
      }
    } finally {
      disposing.delete(this);
    }

    this._navigation().removeEventListener(
      CURRENT_ENTRY_CHANGE_EVENT,
      this._onCurrentEntryChange,
    );
    this._navigation().removeEventListener(NAVIGATE_EVENT, this._intercept);
  }
}

// Core's removeFrom: drops the listener and returns what remains.
function removeFrom(
  listeners: UrlChangeListener[],
  listener: UrlChangeListener,
): UrlChangeListener[] {
  const index = listeners.indexOf(listener);

  if (index >= 0) listeners.splice(index, 1);

  return listeners;
}

/** A [UIRouterPlugin](https://ui-router.github.io/core/docs/latest/interfaces/_interface_.uirouterplugin.html) that gets/sets the current location using the browser's `location` and `navigation` apis */
// A function declaration: router.plugin() installs it with `new`.
export function navigationLocationPlugin(
  router: UIRouter,
  options: NavigationLocationPluginOptions = {},
): LocationPlugin {
  const service = (router.locationService = new NavigationLocationService(
    router,
    options,
  ));

  const configuration = (router.locationConfig = new BrowserLocationConfig(
    router,
    true,
  ));

  return {
    name: 'vanilla.navigationLocation',
    service,
    configuration,
    dispose(r: UIRouter) {
      r.dispose(service);
      r.dispose(configuration);
    },
  };
}
