/**
 * The browser Navigation API location for the modular runtime (#2636,
 * #2505). Installing `navigationLocationPlugin` is the only way this module
 * enters a bundle.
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
  stripLastPathElement,
} from './browser-location.ts';
import { installLocation } from './url-service.ts';
import type {
  BrowserDocument,
  BrowserLocation,
  BrowserUrlConfig,
  BrowserUrls,
} from './browser-location.ts';
import { addListener } from './globals.ts';
import { searchValues } from './memory-location.ts';
import type { BrowserLocationRouter } from './push-state-location.ts';
import { RejectType } from './rejection.ts';
import type { UIRouter } from './router.ts';
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';
import type {
  InstalledLocation,
  LocationPlugin,
  LocationServices,
  UrlChangeEvent,
} from './url-service.ts';
import { splitUrl } from '@repo/router-url/url-parts';

const DEV = import.meta.env?.DEV !== false;

// The host's timers: the runtime compiles without the DOM lib. Its handle stays opaque.
interface TimerHandle {
  readonly timer: never;
}

declare function setTimeout(callback: () => void, ms: number): TimerHandle;
declare function clearTimeout(handle?: TimerHandle): void;

// The host's DOMException, as a cancelled navigation rejects with.
declare const DOMException: new (message?: string, name?: string) => Error;

// ES2022 has no console.
declare const console: { warn(...data: unknown[]): void };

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

/** Minimal `NavigationHistoryEntry` members the service reads. */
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
}

/** Minimal `NavigationPrecommitController` members the service calls. */
export interface BrowserNavigationPrecommitController {
  /** Changes the url the navigation commits. */
  redirect(url: string): void;
}

/** Options accepted by `NavigateEvent.intercept()`. */
export interface BrowserNavigationInterceptOptions {
  /** Async handler that runs before the navigation commits; a rejection cancels the navigation. */
  precommitHandler?: (
    controller: BrowserNavigationPrecommitController,
  ) => Promise<void>;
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

/** Minimal `NavigateEvent` members the service reads and calls. */
export interface BrowserNavigateEvent {
  /** The navigation kind (`push`, `replace`, `reload`, or `traverse`). */
  readonly navigationType: BrowserNavigationType;
  /** Whether `intercept()` is permitted on this event. */
  readonly canIntercept: boolean;
  /** Whether an earlier listener called `preventDefault()`. */
  readonly defaultPrevented: boolean;
  /** Whether the navigation can be cancelled, as a `precommitHandler` needs. */
  readonly cancelable?: boolean;
  /** A form submission's data, or `null`. */
  readonly formData?: object | null;
  /** A download's filename, or `null` for a navigation that isn't one. */
  readonly downloadRequest?: string | null;
  /** Opaque metadata passed via `navigate()` / `traverseTo()` options. */
  readonly info?: unknown;
  /** Abort signal that fires if this navigation is superseded or cancelled. */
  readonly signal: BrowserAbortSignal;
  /** The destination, when the Navigation API supplies one. */
  readonly destination?: BrowserNavigationDestination;
  /** Turns the navigation into a same-document navigation. */
  intercept(options?: BrowserNavigationInterceptOptions): void;
  /** Triggers browser scroll restoration manually. */
  scroll(): void;
}

/** Minimal `NavigationCurrentEntryChangeEvent` members the service reads. */
export interface BrowserNavigationCurrentEntryChangeEvent extends UrlChangeEvent {
  /** The navigation kind that produced this entry change, or `null`. */
  readonly navigationType: BrowserNavigationType | null;
  /** The history entry navigated away from; Firefox sometimes reports `null`. */
  readonly from: BrowserNavigationHistoryEntry | null;
}

/** Minimal `window.navigation` members the service drives. */
export interface BrowserNavigation {
  /** The active session history entry, or `null`. */
  readonly currentEntry: BrowserNavigationHistoryEntry | null;
  /** The session history entries of this document. */
  entries(): readonly BrowserNavigationHistoryEntry[];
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

/** The document members the service reads: `<base href>`, and the layout it forces before scroll restoration. */
export interface BrowserNavigationDocument extends BrowserDocument {
  /** The root element, read to flush layout before scroll restoration. */
  readonly documentElement?: {
    /** Its layout height, in pixels. */
    readonly scrollHeight: number;
  } | null;
}

/** The `window` members the navigation location uses. */
export interface BrowserNavigationWindow {
  /** The window's location object. */
  readonly location: BrowserLocation;
  /** The window's Navigation API object, when the host supports it. */
  readonly navigation?: BrowserNavigation;
  /** The window's document, when present. */
  readonly document?: BrowserNavigationDocument;
}

/** The transition members the service reads: core 6's and the runtime's transitions both have them. */
export interface NavigationTransition {
  /** The transition's number, in creation order. */
  readonly $id: number;
  /** Set once the transition settles: true on success. */
  readonly success?: boolean;
  /** Settles when the transition does. */
  readonly promise: PromiseLike<unknown>;
  /** The transition this one redirected from. */
  redirectedFrom(): NavigationTransition | null;
  /** The options the transition started with. */
  options(): {
    /** What started it: `'url'` for a url sync. */
    readonly source?: string;
  };
  /** Why the transition failed, if it did. */
  error():
    | {
        /** The rejection type, as `RejectType`. */
        readonly type: number;
      }
    | undefined;
}

/**
 * The router members the service reads. Core 6's router and the runtime's
 * both have them, so an adapter for core 6 can build the service without a
 * cast.
 *
 * @typeParam T - The router's transition.
 */
export interface NavigationLocationRouter<
  T extends NavigationTransition = Transition,
> extends BrowserLocationRouter {
  /** Installed with the location; read on each url read and write. */
  readonly urlService?: {
    /** The url config the location reads: the hash prefix too, for hash urls. */
    readonly config: BrowserUrlConfig;
    /** The best url rule for a url, if any: `precommit` reads which rule it is. */
    match(url: { path: string; search: RawParams; hash: string }):
      | {
          /** The matched rule. */
          readonly rule: {
            /** The rule's sort group; the `otherwise` rule has none. */
            readonly _group?: number;
          };
        }
      | null
      | undefined;
    /**
     * Core's `UrlRouter.update`: `true` reads the url as the one to put back
     * after a rejected transition, nothing puts that url back. The service
     * calls it with `true` once a `precommit` navigation has committed, which
     * no url change listener hears of, and without it after a rollback
     * traversal the browser refused. The runtime's url service has it; an
     * adapter for core 6 supplies one that calls `urlRouter.update()`.
     */
    _update?(read?: true): void;
  };
  /** Where the service reads which transition started last. */
  readonly globals: {
    /** The `$id` of the transition that started last. */
    readonly lastStartedTransitionId: number;
  };
  /** Where the service watches transitions. */
  readonly transitionService: {
    /** Registers a hook for each transition created; returns its deregistration. */
    onCreate(
      criteria: Record<string, never>,
      callback: (transition: T) => void,
      // oxlint-disable-next-line typescript/no-unsafe-function-type -- core 6 types a deregistration as Function
    ): Function;
    /** Registers a hook for each successful transition; returns its deregistration. */
    onSuccess(
      criteria: Record<string, never>,
      callback: (transition: T) => void,
      options: { priority: number },
      // oxlint-disable-next-line typescript/no-unsafe-function-type -- core 6 types a deregistration as Function
    ): Function;
  };
  /** Where the service reports a rollback traversal the browser refuses. */
  readonly stateService: {
    /** The router's error handler. */
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- an error of any kind, as core's
    defaultErrorHandler(): (error: unknown) => void;
  };
}

/**
 * Shape of the `info` payload the service passes to `navigation.navigate()`,
 * and the type of {@link UIRouterNavigateEvent.info}, as core 6's plugin.
 *
 * @typeParam R - The router.
 */
export interface UIRouterNavigateInfo<
  R extends object = UIRouter,
> extends Record<PropertyKey, unknown> {
  /** The router whose location service started the navigation. */
  uiRouter: R;
}

/** A `navigate` event whose `info` marks it as started by a {@link NavigationLocationService}. */
export interface UIRouterNavigateEvent<
  R extends object = UIRouter,
> extends BrowserNavigateEvent {
  /** Metadata identifying the router that started the navigation. */
  readonly info: UIRouterNavigateInfo<R>;
}

/**
 * What a {@link NavigationLocationServiceOptions.interceptTraverse} callback
 * returns: `event.intercept()` options whose `handler` receives the router
 * transition the traversal settled on.
 *
 * @typeParam T - The router's transition.
 */
export interface NavigationTraverseInterceptOptions<
  T extends NavigationTransition = Transition,
> extends Omit<BrowserNavigationInterceptOptions, 'handler'> {
  /**
   * Runs once the router transition the traversal started, including its
   * redirects, has settled.
   *
   * @param transition - The last transition of that redirect chain, or
   * `undefined` when the traversal's URL started no transition.
   */
  handler?: (transition: T | undefined) => void | PromiseLike<void>;
}

/**
 * Options for {@link NavigationLocationService}.
 *
 * @typeParam T - The router's transition.
 * @typeParam R - The router.
 */
export interface NavigationLocationServiceOptions<
  T extends NavigationTransition = Transition,
  R extends object = UIRouter,
> {
  /** The window providing `location`, `navigation` and `document`; defaults to `globalThis`. */
  window?: BrowserNavigationWindow;
  /** The document to flush layout on; defaults to the window's. */
  document?: BrowserNavigationDocument;
  /** The Navigation API object to drive; defaults to the window's. */
  navigation?: BrowserNavigation;
  /** @internal Where the url sits in the browser's; the hash-navigation plugin passes the fragment. */
  _urls?: BrowserUrls;
  /**
   * Called for each navigation this service starts, after the router
   * transition has committed. Its return value is handed to
   * `event.intercept()` over a default `focusReset: 'manual'`.
   */
  intercept?: (
    event: UIRouterNavigateEvent<R>,
  ) => BrowserNavigationInterceptOptions;
  /**
   * Intercepts browser-initiated back/forward traversals so scroll restoration
   * waits until the router transition (including redirects) settles. Pass
   * `true` for the defaults, or a callback returning
   * {@link NavigationTraverseInterceptOptions}.
   */
  interceptTraverse?:
    | true
    | ((event: BrowserNavigateEvent) => NavigationTraverseInterceptOptions<T>);
  /**
   * Runs the router transition of a push or replace navigation this service
   * did not start, such as a link or `navigation.navigate()`, before the
   * browser commits its url.
   *
   * Absent, the browser commits the url first and the transition starts at
   * `currententrychange`, so a guard that rejects it runs after the url has
   * changed, and the service rolls the url back. Passed, the service
   * intercepts each such navigation to a url of the router's that a url rule
   * other than `otherwise` matches, with a `precommitHandler` that runs the
   * transition, including its redirects:
   *
   * - A rejected or ignored transition cancels the navigation, so the url and
   *   history never change.
   * - A redirect commits the redirect target's url as the navigation's single
   *   entry, through `NavigationPrecommitController.redirect()`.
   *
   * The navigation commits same-document, with `focusReset: 'manual'`. A url
   * of the router's is one below the base href, or for hash urls a fragment
   * of the page's own path and query. Navigations the browser won't let the
   * service cancel or intercept, form submissions, downloads, traversals and
   * reloads keep the commit-first behaviour, as does every navigation in a
   * browser without `NavigationPrecommitController`, and every navigation
   * while the router is not listening to the url.
   *
   * `NavigationPrecommitController` is looked up on the `window` option when
   * one is given, and on `globalThis` otherwise, also when only `navigation`
   * is given. A `window` option without it, such as a partial stand-in, turns
   * the option off; the development build warns when `globalThis` has one.
   */
  precommit?: boolean;
}

// Routers a NavigationLocationService serves, so its own navigations are known without a core class.
const served = new WeakSet();

/**
 * Whether a `navigate` event was started by a {@link NavigationLocationService},
 * narrowing `event.info` to {@link UIRouterNavigateInfo}.
 */
export function isUIRouterNavigateEvent<R extends object = UIRouter>(
  event?: BrowserNavigateEvent,
): event is UIRouterNavigateEvent<R> {
  const info: unknown = event?.info;

  return (
    (typeof info === 'object' || typeof info === 'function') &&
    info !== null &&
    'uiRouter' in info &&
    typeof info.uiRouter === 'object' &&
    info.uiRouter !== null &&
    served.has(info.uiRouter)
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

// The url in the browser's path, under `<base href>`.
const pathUrls: BrowserUrls = {
  read: (location, config) => readBrowserUrl(location, config.baseHref()),
  write: (url, _location, config) => composeNavigateUrl(url, config.baseHref()),
  // A path outside the base href belongs to whatever else the origin serves.
  owns: ({ pathname }, _location, config) =>
    `${pathname}/`.startsWith(`${stripLastPathElement(config.baseHref())}/`),
};

// Firefox repeats currententrychange, from the entry it is already on, after an intercepted traversal in an iframe (#1192); a `null` from is never a repeat.
const isRepeat = (
  { navigationType, from }: BrowserNavigationCurrentEntryChangeEvent,
  current: BrowserNavigationHistoryEntry | null,
): boolean =>
  from !== null &&
  (navigationType === 'traverse'
    ? from === current
    : from.url === current?.url);

// A window option that is a partial stand-in turns precommit off without a sign.
const warnPartialWindow = ({
  precommit,
  window,
}: Pick<NavigationLocationServiceOptions, 'precommit' | 'window'>): void => {
  if (
    precommit &&
    window &&
    !('NavigationPrecommitController' in window) &&
    'NavigationPrecommitController' in browserGlobals
  )
    console.warn(
      'precommit is off: the window option has no NavigationPrecommitController',
    );
};

// The first transition of a redirect chain.
const firstOf = (transition: NavigationTransition): NavigationTransition => {
  let first = transition;

  for (let from = first.redirectedFrom(); from; from = from.redirectedFrom())
    first = from;

  return first;
};

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection reason is untyped; only its name is read
const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AbortError';

// Core's limit on consecutive redirects, applied to url rules that rewrite a precommitted navigation's url.
const MAX_URL_REWRITES = 20;

// The redirect chain a url sync started: its latest transition.
interface Chain<T> {
  transition?: T;
}

// A precommitted navigation's router url while its transition runs; a redirect rewrites it.
interface Precommit<T> extends Chain<T> {
  url: string;
  redirected?: true;
}

// How long a rollback traversal overtaken by a push before its navigate event may stay unsettled before treating it as dropped by Firefox (#2741).
const WATCHDOG_MS = 500;

// One rollback traversal; it travels as the traversal's navigate `info`, so only it can claim its landing.
interface Attempt {
  readonly key: string;
  // A newer navigation committed before the traversal landed.
  overtaken: boolean;
  // Armed when a push arrives before the traversal's navigate event; firing treats it as dropped.
  watchdog?: TimerHandle;
  // True until this attempt's own navigate event fires; Firefox drops an overtaken traversal when pushed before then.
  fresh: boolean;
}

/**
 * Core 6's `NavigationLocationService` on the runtime: reads `location`,
 * writes through `navigation.navigate()`, listens to `currententrychange` and
 * `navigate`, and rolls back an aborted url-started transition by traversing
 * history (#2505).
 *
 * Its state is private. An adapter wraps it rather than extending it: every
 * type it reads at a boundary is structural, so core 6's router fits.
 *
 * @typeParam T - The router's transition.
 * @typeParam R - The router.
 */
export class NavigationLocationService<
  T extends NavigationTransition = Transition,
  R extends NavigationLocationRouter<T> = UIRouter &
    NavigationLocationRouter<T>,
> implements LocationServices {
  readonly #router: R;
  readonly #location: BrowserLocation;
  readonly #navigation: BrowserNavigation;
  readonly #document: BrowserNavigationDocument | undefined;
  readonly #options: NavigationLocationServiceOptions<T, R>;
  readonly #urls: BrowserUrls;
  readonly #listeners: ((event: UrlChangeEvent) => void)[] = [];
  readonly #stopTracking: () => void;
  // This service's rollback traversals: another router's on the same window are not ours to claim.
  readonly #attempts = new WeakSet<Attempt>();
  // The browser reuses a queued traversal to the same entry and drops the newer call's info.
  readonly #inFlight = new Map<string, Attempt>();
  // Firefox returns a dropped traversal's promises for every traverseTo() to its entry, until a history traversal lands there.
  readonly #dead = new Set<string>();
  #inEntryChangeListener = false;
  // The url is being put back after a rollback that never landed: the router already holds its state.
  #quiet = false;
  #disposed = false;
  // The entry of the last successful transition: where a rollback returns.
  #committed: string | undefined;
  // That entry's url: moving between entries with the same url starts no transition.
  #committedUrl: string | null | undefined;
  // The rollback traversal no newer navigation has committed over yet.
  #pending: Attempt | undefined;
  // The rollback traversal now navigating, and the entry the user is on as it leaves.
  #landing: { attempt: Attempt; from: string | undefined } | undefined;
  // A success during a rollback traversal skipped the url service's read of a url that is about to change.
  #stale = false;
  // The precommitted navigation whose transition is running.
  #precommit: Precommit<T> | undefined;
  // The precommitted navigation about to commit, whose transition already ran.
  #precommitted: Precommit<T> | undefined;

  readonly #onCurrentEntryChange = (
    event: BrowserNavigationCurrentEntryChangeEvent,
  ): void => {
    try {
      this.#entryChange(event);
    } finally {
      this.#syncCommitted();
    }
  };

  #entryChange(event: BrowserNavigationCurrentEntryChangeEvent): void {
    const current = this.#navigation.currentEntry;
    // The precommitHandler ran this commit's transition.
    const ran = event.navigationType !== 'traverse' && this.#precommitted;

    if (ran) this.#precommitted = undefined;

    if ((!ran && isRepeat(event, current)) || this.#quiet) return;

    const arrival = this.#landing;
    this.#landing = undefined;

    if (arrival && current?.key === arrival.attempt.key) {
      if (this.#pending === arrival.attempt) this.#pending = undefined;

      this.#retire(arrival.attempt);

      // The router already holds the state of the entry it rolled back to.
      if (!arrival.attempt.overtaken) {
        this.#read();

        return;
      }

      // The user moved on before it landed, so it returns to where they were.
      if (arrival.from !== undefined && this.#rollBack(arrival.from)) return;
    }

    if (this.#pending) this.#pending.overtaken = true;

    this.#pending = undefined;

    // The url service reads the committed url, and a rollback returns to its entry.
    if (ran) {
      this.#update(true);
      this.#commit();

      return;
    }

    // A listener can cause a nested entry change; restore, so the outer sync still reads its own.
    const outer = this.#inEntryChangeListener;
    this.#inEntryChangeListener = event.navigationType === 'traverse';

    try {
      // Live, as core: a listener removed mid-notify isn't called, and one added is.
      this.#listeners.forEach((listener) => listener(event));
    } finally {
      this.#inEntryChangeListener = outer;
    }
  }

  // Keeps this service's own navigations same-document; another router's are not ours.
  readonly #intercept = (event: BrowserNavigateEvent): void => {
    // SAFETY: membership is by identity, and a non-object is never a member.
    const attempt = event.info as Attempt;
    const ours = this.#attempts.has(attempt);

    this.#landing = ours
      ? { attempt, from: this.#navigation.currentEntry?.key }
      : undefined;

    if (ours) attempt.fresh = false;
    else if (event.navigationType === 'push')
      for (const other of this.#inFlight.values())
        if (other.fresh)
          other.watchdog ??= setTimeout(() => this.#expire(other), WATCHDOG_MS);

    // intercept() throws on an event an earlier listener cancelled.
    if (!event.canIntercept || event.defaultPrevented) return;

    // A rollback traversal stays same-document without running the app's intercept for a rejected transition.
    if (ours) {
      event.intercept({ focusReset: 'manual', handler: resolved });

      return;
    }

    if (!isUIRouterNavigateEvent<R>(event)) {
      this.#interceptPrecommit(event);
      this.#interceptTraverse(event);

      return;
    }

    if (event.info.uiRouter !== this.#router) return;

    // Focus stays put, as under pushStateLocationPlugin; the option's own focusReset wins.
    event.intercept({
      focusReset: 'manual',
      ...(this.#options.intercept?.(event) ?? { handler: resolved }),
    });
  };

  /**
   * Creates the service and starts listening to the Navigation API.
   *
   * @throws Error without the Navigation API.
   */
  constructor(router: R, options: NavigationLocationServiceOptions<T, R> = {}) {
    // SAFETY: as core's, outside a browser the service throws on first use.
    const host = options.window ?? (browserGlobals as BrowserNavigationWindow);
    const navigation = options.navigation ?? host.navigation;

    if (!navigation)
      throw new Error(
        DEV
          ? `NavigationLocationService requires the Navigation API (globalThis.navigation); use ${options._urls ? 'hashHistoryLocationPlugin' : 'pushStateLocationPlugin'} where it is unavailable`
          : 'UIR26',
      );

    this.#router = router;
    this.#location = host.location;
    this.#navigation = navigation;
    this.#document = options.document ?? host.document;
    this.#options = options;
    this.#urls = options._urls ?? pathUrls;

    if (DEV) warnPartialWindow(options);
    served.add(router);
    brandLocation(this, () => this.#flight() !== undefined);

    this.#committed = navigation.currentEntry?.key;
    this.#committedUrl = navigation.currentEntry?.url;

    // Runs right after the url-writing hook (9999), once the new entry has committed.
    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    this.#stopTracking = router.transitionService.onSuccess(
      {},
      () => {
        // While a rollback traversal is in flight, the url is the rejected one it is leaving.
        const flight = this.#flight();

        this.#stale = flight !== undefined;
        this.#commit(flight?.key);
      },
      { priority: 9998 },
    ) as () => void;

    navigation.addEventListener(
      'currententrychange',
      this.#onCurrentEntryChange,
      false,
    );
    navigation.addEventListener('navigate', this.#intercept);
  }

  /**
   * Gets, or sets with `navigation.navigate()` and then gets, the url. Unlike
   * core, `state` reaches the history entry.
   */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- opaque Navigation API state value
  url(newUrl?: string, replace = true, state: unknown = null): string {
    const taken = this.#precommit?.transition;

    // A newer transition took over: its url is compared with the browser's, and navigating to it cancels the precommitted navigation.
    if (
      newUrl !== undefined &&
      taken &&
      this.#router.globals.lastStartedTransitionId > taken.$id
    )
      this.#precommit = undefined;

    // The rejected url a rollback traversal is leaving is wanted again, so its entry stays.
    if (newUrl !== undefined && newUrl === this.#get() && this.#pending) {
      this.#pending.overtaken = true;
      this.#pending = undefined;
    } else if (newUrl !== undefined && newUrl !== this.#get()) {
      const precommit = this.#precommit;

      // A redirect, or the url rules' put-back, during the transition decides the url the navigation commits.
      if (precommit) {
        precommit.url = newUrl;
        precommit.redirected = true;

        return buildUrl(this);
      }

      const fullUrl = this.#urls.write(newUrl, this.#location, this.#config());

      const { committed } = this.#navigation.navigate(fullUrl, {
        state,
        info: {
          uiRouter: this.#router,
          title: null,
        } satisfies UIRouterNavigateInfo<R>,
        history: replace ? 'replace' : 'push',
      });

      // A navigation cancelled or superseded before it commits rejects committed with an AbortError, which nothing else awaits.
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- rejection reason is untyped
      void committed?.catch((error: unknown) => {
        if (!isAbortError(error)) throw error;
      });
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

  /**
   * Traverses back to the entry of the last successful transition, in place
   * of core's replace, when a transition the url started is aborted. Returns
   * `false`, so the url service replaces as core does, for an ignored
   * transition, one the url didn't start, or when that entry is gone or
   * current.
   */
  rollback(_url: string, transition: NavigationTransition): boolean {
    const committed = this.#committed;

    if (
      transition.error()?.type !== RejectType.ABORTED ||
      firstOf(transition).options().source !== 'url' ||
      committed === undefined
    )
      return false;

    if (committed !== this.#navigation.currentEntry?.key)
      return this.#rollBack(committed);

    // The navigation that overtook a rollback was rejected too, after its late landing: the user belongs where it landed.
    if (this.#landing?.attempt.key === committed)
      this.#landing.attempt.overtaken = false;
    else if (this.#pending && this.#pending.key !== committed) {
      this.#pending.overtaken = true;
      this.#pending = undefined;
    }

    return false;
  }

  /** Drops the listeners without calling them, unlike core, and stops listening to the Navigation API. */
  dispose(): void {
    this.#disposed = true;
    // Emptied in place, so a notify in progress stops.
    this.#listeners.length = 0;
    this.#pending = undefined;
    this.#landing = undefined;
    this.#precommit = undefined;
    this.#precommitted = undefined;

    for (const attempt of this.#inFlight.values()) this.#retire(attempt);

    this.#stopTracking();
    this.#navigation.removeEventListener(
      'currententrychange',
      this.#onCurrentEntryChange,
      false,
    );
    this.#navigation.removeEventListener('navigate', this.#intercept);
  }

  #config(): BrowserUrlConfig {
    // SAFETY: the plugin installs the url service with this service; core reads its config the same way.
    return this.#router.urlService!.config;
  }

  #get(): string {
    // A precommitted navigation's url is the router's while its transition runs.
    return (
      this.#precommit?.url ?? this.#urls.read(this.#location, this.#config())
    );
  }

  // The rollback traversal in flight, if any: committed over by nothing newer, or landing.
  #flight(): Attempt | undefined {
    return this.#pending ?? this.#landing?.attempt;
  }

  // Core's UrlRouter.update: `true` reads the url, nothing puts the read url back. The one place the service reaches into the url service.
  #update(read?: true): void {
    this.#router.urlService?._update?.(read);
  }

  // The url service's read and the committed entry, once a success during a rollback traversal skipped them; held while one is still in flight.
  #read(): void {
    if (!this.#stale) return;

    const flight = this.#flight();

    if (flight) {
      this.#commit(flight.key);

      return;
    }

    this.#stale = false;
    this.#update(true);
    this.#commit();
  }

  // Records the entry a rollback returns to: `key`'s, or the current one.
  #commit(key?: string): void {
    const navigation = this.#navigation;

    const entry =
      key === undefined
        ? navigation.currentEntry
        : navigation.entries().find((each) => each.key === key);

    this.#committed = key ?? entry?.key;
    this.#committedUrl = entry?.url;
  }

  // Moving between entries with the same url starts no transition, so no success updates the committed entry.
  #syncCommitted(): void {
    const entry = this.#navigation.currentEntry;

    if (
      !this.#pending &&
      !this.#landing &&
      entry &&
      entry.url === this.#committedUrl
    )
      this.#committed = entry.key;
  }

  #retire(attempt: Attempt): void {
    clearTimeout(attempt.watchdog);
    attempt.watchdog = undefined;

    if (this.#inFlight.get(attempt.key) === attempt)
      this.#inFlight.delete(attempt.key);
  }

  #settled(attempt: Attempt): void {
    clearTimeout(attempt.watchdog);
    attempt.watchdog = undefined;
    this.#dead.delete(attempt.key);
  }

  // A traversal that never lands leaves the rejected url in place unless a newer navigation took over.
  #answer(attempt: Attempt): void {
    if (this.#pending !== attempt) return;

    this.#pending = undefined;
    // The put-back replace is not a url change to sync: the router already holds the state, URL-less or not.
    this.#quiet = true;

    try {
      this.#update();
    } finally {
      this.#quiet = false;
    }

    this.#read();
  }

  // Firefox drops a traversal a push before its navigate event overtakes, then hands its info to the next history traversal to that entry.
  #expire(attempt: Attempt): void {
    this.#retire(attempt);
    this.#attempts.delete(attempt);
    this.#dead.add(attempt.key);
    this.#answer(attempt);
  }

  // Starts a traversal to `key`, or joins the one queued there; `false` when the entry is gone or its traversal was dropped.
  #rollBack(key: string): boolean {
    const navigation = this.#navigation;

    const attempt: Attempt = this.#inFlight.get(key) ?? {
      key,
      overtaken: false,
      fresh: true,
    };

    attempt.overtaken = false;
    attempt.fresh = true;
    this.#inFlight.set(key, attempt);
    // Set before traversing: a navigation started from inside traverseTo() must overtake it.
    this.#pending = attempt;

    if (
      this.#dead.has(key) ||
      !navigation.entries().some((entry) => entry.key === key)
    ) {
      this.#pending = undefined;
      this.#retire(attempt);

      return false;
    }

    this.#attempts.add(attempt);

    const { committed, finished } = navigation.traverseTo(key, {
      info: attempt,
    });

    void committed?.then(() => {
      this.#settled(attempt);

      if (this.#pending === attempt) this.#pending = undefined;
    }, this.#fail(attempt));

    // finished rejects with committed's reason, or with an intercept handler's, which navigateerror reports.
    void finished?.catch(() => undefined);

    return true;
  }

  #fail(attempt: Attempt) {
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection reason is untyped
    return (error: unknown): void => {
      this.#settled(attempt);

      // The service is gone, or the attempt expired.
      if (this.#disposed || !this.#attempts.has(attempt)) return;

      if (this.#landing?.attempt === attempt) this.#landing = undefined;

      this.#retire(attempt);

      // Superseded by a newer navigation.
      if (isAbortError(error)) {
        if (this.#pending === attempt) this.#pending = undefined;

        return;
      }

      this.#answer(attempt);
      this.#router.stateService.defaultErrorHandler()(error);
    };
  }

  // Follows the redirect chain of the transition a url sync starts while `starts()` holds, keeping its latest in `chain.transition`.
  #follow(event: BrowserNavigateEvent, chain: Chain<T>, starts: () => boolean) {
    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const stop = this.#router.transitionService.onCreate({}, (created) => {
      // Only the url sync starts the chain; a redirect or app go() in the navigate window must not (#2491).
      if (
        chain.transition
          ? firstOf(created) === firstOf(chain.transition)
          : starts()
      )
        chain.transition = created;
    }) as () => void;

    // The aborting navigation's currententrychange fires before a microtask would, so the watcher goes synchronously.
    const aborted = new Promise<void>((resolve) =>
      event.signal.addEventListener(
        'abort',
        () => {
          stop();
          resolve();
        },
        { once: true },
      ),
    );

    return {
      stop,
      // Resolves once the chain has settled, or the navigation is aborted.
      settle: async () => {
        // A redirect replaces the awaited transition before its promise settles.
        for (
          let awaited = chain.transition;
          awaited && !event.signal.aborted;
        ) {
          await Promise.race([
            Promise.resolve(awaited.promise).catch(() => undefined),
            aborted,
          ]);
          awaited = awaited === chain.transition ? undefined : chain.transition;
        }

        stop();
      },
    };
  }

  #interceptPrecommit(event: BrowserNavigateEvent): void {
    const { navigationType, destination } = event;

    if (
      !this.#options.precommit ||
      (navigationType !== 'push' && navigationType !== 'replace') ||
      !event.cancelable ||
      event.formData ||
      event.downloadRequest !== null ||
      !destination ||
      !this.#listeners.length ||
      !(
        'NavigationPrecommitController' in
        (this.#options.window ?? browserGlobals)
      )
    )
      return;

    const { path, search, hash } = splitUrl(
      destination.url.replace(/^[^/]*\/\/[^/?#]*/, ''),
    );

    const config = this.#config();
    const to = { pathname: path, search, hash };

    if (!this.#urls.owns(to, this.#location, config)) return;

    const url = this.#urls.read(to, config);
    const parts = splitUrl(url);

    const best = this.#router.urlService!.match({
      path: parts.path,
      search: searchValues(parts.search.slice(1)),
      hash: parts.hash.slice(1),
    });

    // otherwise() matches every url, so only a rule of the app's own makes one the router's; it alone has no group.
    if (best?.rule._group === undefined) return;

    event.intercept({
      focusReset: 'manual',
      precommitHandler: (controller) =>
        this.#beforeCommit(event, { url }, controller),
    });
  }

  async #beforeCommit(
    event: BrowserNavigateEvent,
    precommit: Precommit<T>,
    controller: BrowserNavigationPrecommitController,
  ): Promise<void> {
    event.signal.addEventListener(
      'abort',
      () => {
        if (this.#precommit === precommit) this.#precommit = undefined;

        if (this.#precommitted === precommit) this.#precommitted = undefined;
      },
      { once: true },
    );
    this.#precommit = precommit;

    let syncing = true;
    const chain = this.#follow(event, precommit, () => syncing);

    try {
      // A string url rule rewrites the url without a transition; sync the rewritten url, as its commit would.
      let synced: string | undefined;

      for (
        let rewrites = 0;
        !precommit.transition &&
        synced !== precommit.url &&
        rewrites <= MAX_URL_REWRITES;
        rewrites++
      ) {
        synced = precommit.url;
        // Live, as an entry change's notify.
        this.#listeners.forEach((listener) => listener({ url: synced }));
      }

      syncing = false;
      await chain.settle();

      // Throwing cancels the navigation before its url commits, so the put-back finds nothing to undo.
      if (
        // A sync that starts no transition is allowed, unless its url rules were still rewriting the url.
        (precommit.transition
          ? precommit.transition.success === false
          : synced !== precommit.url) ||
        event.signal.aborted ||
        this.#precommit !== precommit
      )
        throw new DOMException(
          DEV ? 'The router did not take the navigation' : undefined,
          'AbortError',
        );

      if (precommit.redirected)
        controller.redirect(
          this.#urls.write(precommit.url, this.#location, this.#config()),
        );

      this.#precommitted = precommit;
    } finally {
      chain.stop();

      if (this.#precommit === precommit) this.#precommit = undefined;
    }
  }

  #interceptTraverse(event: BrowserNavigateEvent): void {
    const option = this.#options.interceptTraverse;

    if (!option || event.navigationType !== 'traverse') return;

    const { handler, ...options } = option === true ? {} : option(event);
    // currententrychange runs the URL sync before the handler, so the transition is created by then.
    const chain: Chain<T> = {};

    const { stop, settle } = this.#follow(
      event,
      chain,
      () => this.#inEntryChangeListener,
    );

    const finish = async (): Promise<void> => {
      await settle();

      if (!event.signal.aborted) {
        await handler?.(chain.transition);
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
        handler: () => (settled ??= finish()),
      });
    } catch (error) {
      stop();
      throw error;
    }
  }
}

const resolved = (): Promise<void> => Promise.resolve();

/** A navigation service class the plugin builds in place of its own: a subclass, usually. */
export type NavigationLocationServiceClass = new (
  router: UIRouter,
  options: NavigationLocationServiceOptions,
) => LocationServices;

/** What the plugin passes a fallback location plugin. */
export interface NavigationLocationFallbackOptions {
  /** The plugin's `baseHref` option. */
  baseHref?: string;
  /** The plugin's `document` option. */
  document?: BrowserDocument;
}

/**
 * A location plugin to install where the Navigation API is missing, such as
 * `pushStateLocationPlugin`. It keeps none of this plugin's `intercept`,
 * `interceptTraverse`, `precommit` or traversal rollback.
 */
export type NavigationLocationFallback = (
  router: UIRouter,
  options: NavigationLocationFallbackOptions,
) => LocationPlugin;

/** Options for {@link navigationLocationPlugin}. */
export interface NavigationLocationPluginOptions extends NavigationLocationServiceOptions {
  /** The base href, in place of the document's `<base href>`. */
  baseHref?: string;
  /**
   * The location plugin to install where the Navigation API is missing, such
   * as `pushStateLocationPlugin`; it gets `baseHref` and `document`. Without
   * one, the plugin throws there.
   */
  fallback?: NavigationLocationFallback;
  /**
   * The service to install: a class the plugin builds with the router and
   * these options, or an instance built by hand. Defaults to
   * {@link NavigationLocationService}.
   */
  service?: LocationServices | NavigationLocationServiceClass;
}

/**
 * Core 6's `navigationLocationPlugin` on the runtime: the Navigation API
 * location, with `<base href>` support, `intercept` and `interceptTraverse`,
 * and traversal rollback of an aborted url-started transition (#2505).
 *
 * @example
 * ```ts nocheck
 * router.plugin(navigationLocationPlugin, {
 *   interceptTraverse: true,
 *   fallback: pushStateLocationPlugin,
 * });
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function navigationLocationPlugin(
  router: UIRouter,
  options: NavigationLocationPluginOptions = {},
): InstalledLocation {
  // SAFETY: as core's, outside a browser the plugin throws on first use.
  const host = options.window ?? (browserGlobals as BrowserNavigationWindow);
  const { fallback, service: given } = options;

  if (fallback && !(options.navigation ?? host.navigation)) {
    const plugin = fallback(router, {
      baseHref: options.baseHref,
      document: options.document,
    });

    // A fallback of the app's own may return core's LocationPlugin shape alone, and install nothing.
    const { urlService } = installLocation(
      router,
      plugin.name,
      plugin.service,
      plugin.configuration,
    );

    return Object.assign(plugin, { urlService });
  }

  const service =
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a class or an instance
    typeof given === 'function'
      ? new given(router, options)
      : (given ?? new NavigationLocationService(router, options));

  // Urls outside the path take core's hash-mode hrefs.
  const config = new BrowserLocationConfig(!options._urls, {
    baseHref: options.baseHref,
    location: host.location,
    document: options.document ?? host.document,
  });

  return installBrowserLocation(
    router,
    'vanilla.navigationLocation',
    service,
    config,
  );
}
