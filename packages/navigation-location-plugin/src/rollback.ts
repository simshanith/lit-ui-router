import {
  PushStateLocationService,
  RejectType,
  Rejection,
  root,
  type Transition,
  type UIRouter,
  type UIRouterPlugin,
} from '@uirouter/core';
import * as v from 'valibot';

/**
 * The key {@link locationRollbackPlugin} keeps its entry index under in
 * `history.state`, beside any keys the app stores there.
 */
export const ROLLBACK_INDEX_KEY = '__uiRouterRollbackIndex';

// SAFETY: @uirouter/core types `root` as `any`; it is the global object in browsers.
const globalRoot = root as typeof globalThis;

// Matches navigationLocationPlugin's name; importing it would bundle the whole service into this entry.
const NAVIGATION_PLUGIN_NAME = 'vanilla.navigationLocation';

/** Identifies one session history entry, and moves to it. */
interface EntryTracker<Mark> {
  /** The current entry, or `undefined` when it can't be identified. */
  mark(): Mark | undefined;
  isCurrent(mark: Mark): boolean;
  /** Starts a traversal to `mark`; `false` when it can't. `onAbort` runs if a newer navigation cancels it. */
  traverseTo(mark: Mark, onAbort: () => void): boolean;
  dispose(): void;
}

/**
 * How {@link locationRollbackPlugin} tracks session history entries:
 *
 * - `'navigation'`: Navigation API entry keys, for
 *   `navigationLocationPlugin`.
 * - `'history'`: an index stamped in `history.state`, for core's
 *   `pushStateLocationPlugin`.
 * - `'none'`: nothing; core's rollback stands.
 */
export type RollbackStrategy = 'history' | 'navigation' | 'none';

/** The plugin object {@link locationRollbackPlugin} returns. */
export interface LocationRollbackPlugin extends UIRouterPlugin {
  /** The strategy in effect; `'none'` when the location service can't be tracked. */
  strategy: RollbackStrategy;
}

/** Options for {@link locationRollbackPlugin}. */
export interface LocationRollbackOptions {
  /** Force a strategy instead of detecting it from the router's location service. */
  strategy?: RollbackStrategy;
}

// history.state is structured-cloned, so a plain object has this realm's Object.prototype; arrays, Maps and Dates don't.
const PlainObject = v.custom<object>(
  (input) =>
    input instanceof Object &&
    Object.getPrototypeOf(input) === Object.prototype,
);

// App keys pass through untouched; only the index is read.
const StampedState = v.pipe(
  PlainObject,
  v.looseObject({
    [ROLLBACK_INDEX_KEY]: v.optional(v.number()),
  }),
);

type StampedState = v.InferOutput<typeof StampedState>;

const EntryState = v.nullable(StampedState);

type EntryState = v.InferOutput<typeof EntryState>;

// `undefined` is state the plugin can't namespace, such as a primitive; it is left alone.
const entryState = (
  source: History | PopStateEvent,
): EntryState | undefined => {
  const result = v.safeParse(EntryState, source.state);

  return result.success ? result.output : undefined;
};

const stamp = (state: EntryState, index: number): StampedState => ({
  ...state,
  [ROLLBACK_INDEX_KEY]: index,
});

interface SettableService {
  _set(state: EntryState, title: string, url: string, replace: boolean): void;
}

// History API: popstate carries no direction, so each entry the service writes carries an index.
function historyTracker(
  service: PushStateLocationService,
): EntryTracker<number> {
  const history = globalRoot.history;
  // SAFETY: every core location service implements _set(state, title, url, replace).
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- _set is protected on BaseLocationServices, so the class and the interface aren't comparable
  const settable = service as unknown as SettableService;
  const originalSet = settable._set;
  const indexNow = () => entryState(history)?.[ROLLBACK_INDEX_KEY];
  const initial = entryState(history);
  let last = initial?.[ROLLBACK_INDEX_KEY] ?? 0;

  if (initial !== undefined && initial?.[ROLLBACK_INDEX_KEY] === undefined) {
    history.replaceState(stamp(initial, last), '');
  }

  settable._set = function (state, title, url, replace) {
    const index = replace ? (indexNow() ?? last) : last + 1;
    // A replace keeps the entry's app state, which core's write-back drops.
    const base = replace ? (entryState(history) ?? null) : state;

    originalSet.call(this, stamp(base, index), title, url, replace);
    last = index;
  };

  // Capture runs before the service's own popstate listener, so the index is current when the sync starts.
  const onPopState = (event: PopStateEvent) => {
    const state = entryState(event);
    const index = state?.[ROLLBACK_INDEX_KEY];

    if (index !== undefined) {
      last = index;

      return;
    }

    // A fragment navigation pushes an unstamped entry after the current one.
    if (state === null) {
      last += 1;
      history.replaceState(stamp(null, last), '');
    }
  };

  globalRoot.addEventListener('popstate', onPopState, { capture: true });

  return {
    mark: indexNow,
    isCurrent: (mark) => indexNow() === mark,
    traverseTo(mark) {
      const current = indexNow();

      // An entry the router didn't write carries no index.
      if (current === undefined) return false;
      history.go(mark - current);

      return true;
    },
    dispose() {
      settable._set = originalSet;
      globalRoot.removeEventListener('popstate', onPopState, {
        capture: true,
      });
    },
  };
}

const onAbortError =
  (onAbort?: () => void) =>
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection reason is untyped; only its name is read
  (error: unknown): void => {
    if (!(error instanceof Error && error.name === 'AbortError')) throw error;
    onAbort?.();
  };

// Navigation API: entries carry stable keys, so the entry to return to is named directly.
function navigationTracker(navigation: Navigation): EntryTracker<string> {
  return {
    mark: () => navigation.currentEntry?.key,
    isCurrent: (mark) => navigation.currentEntry?.key === mark,
    traverseTo(mark, onAbort) {
      if (!navigation.entries().some((entry) => entry.key === mark)) {
        return false;
      }

      const { committed, finished } = navigation.traverseTo(mark);

      // A navigation that supersedes the rollback aborts it, and it never lands; nothing else awaits these.
      void committed?.catch(onAbortError(onAbort));
      void finished?.catch(onAbortError());

      return true;
    },
    dispose: () => undefined,
  };
}

function detectStrategy(router: UIRouter): RollbackStrategy {
  const service = router.locationService;

  // SAFETY: a location plugin's object carries the service it installed.
  const navigationPlugin = router.getPlugin(NAVIGATION_PLUGIN_NAME) as
    | (UIRouterPlugin & { service?: object })
    | undefined;

  if (navigationPlugin?.service === service && globalRoot.navigation) {
    return 'navigation';
  }

  return service instanceof PushStateLocationService ? 'history' : 'none';
}

// A URL-sourced transition a guard aborted, as opposed to an ignored one, which core's replace canonicalizes.
const isRejectedUrlSync = (transition: Transition | undefined): boolean => {
  const error: unknown = transition?.error();

  return (
    error instanceof Rejection &&
    error.type === RejectType.ABORTED &&
    transition?.originalTransition().options().source === 'url'
  );
};

function wrapRouter<Mark>(
  router: UIRouter,
  tracker: EntryTracker<Mark>,
): () => void {
  // oxlint-disable-next-line typescript/no-deprecated -- update() exists only on UrlRouter; UrlService has no rollback seam
  const { urlRouter, urlService } = router;
  const originalUpdate = urlRouter.update;
  const originalSync = urlService.sync;
  let committed = tracker.mark();
  let rejected: Transition | undefined;
  let pending: { mark: Mark } | undefined;

  // A rollback traversal a newer navigation overtook, and the entry to return to if it lands at the next sync.
  let stale:
    | { attempt: { mark: Mark }; mark: Mark; returnTo: Mark | undefined }
    | undefined;

  // A traversal the browser cancelled never lands, so neither its pending nor its overtaken record may outlive it.
  const forget = (attempt: { mark: Mark }) => () => {
    if (pending === attempt) pending = undefined;

    if (stale?.attempt === attempt) stale = undefined;
  };

  // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
  const stopWatching = router.transitionService.onError({}, (transition) => {
    rejected = transition;
  }) as () => void;

  urlRouter.update = function (read?: boolean) {
    if (read) {
      originalUpdate.call(this, read);
      committed = tracker.mark();

      return;
    }

    const transition = rejected;
    rejected = undefined;

    if (
      committed === undefined ||
      !isRejectedUrlSync(transition) ||
      tracker.isCurrent(committed)
    ) {
      originalUpdate.call(this);

      return;
    }

    // Set before traversing: a navigation started from inside traverseTo() must not be swallowed.
    const attempt = { mark: committed };
    pending = attempt;

    if (!tracker.traverseTo(committed, forget(attempt))) {
      pending = undefined;
      originalUpdate.call(this);
    }
  };

  // The traversal lands on the committed entry, whose state the router already holds.
  urlService.sync = function (event) {
    if (pending && tracker.isCurrent(pending.mark)) {
      pending = undefined;
      stale = undefined;

      return;
    }

    // A queued traversal can land after the newer navigation commits, so only the next sync clears an overtaken rollback.
    const overtaken = stale;
    stale = undefined;

    if (
      overtaken?.returnTo !== undefined &&
      tracker.isCurrent(overtaken.mark)
    ) {
      const attempt = { mark: overtaken.returnTo };
      pending = attempt;

      if (tracker.traverseTo(overtaken.returnTo, forget(attempt))) return;

      pending = undefined;
    }

    if (pending) {
      stale = {
        attempt: pending,
        mark: pending.mark,
        returnTo: tracker.mark(),
      };
    }

    pending = undefined;
    originalSync.call(this, event);
  };

  return () => {
    stopWatching();
    urlRouter.update = originalUpdate;
    urlService.sync = originalSync;
    tracker.dispose();
  };
}

function install(
  router: UIRouter,
  strategy: RollbackStrategy,
): (() => void) | undefined {
  const service = router.locationService;

  if (strategy === 'navigation' && globalRoot.navigation) {
    return wrapRouter(router, navigationTracker(globalRoot.navigation));
  }

  if (strategy === 'history' && service instanceof PushStateLocationService) {
    return wrapRouter(router, historyTracker(service));
  }

  return undefined;
}

/**
 * Rolls back a rejected URL change by traversing history to the last committed
 * entry, instead of letting core replace the entry the browser landed on.
 *
 * When a guard aborts a transition that came from the URL, `@uirouter/core`
 * puts the last good URL back by replacing the current entry: a rejected back
 * turns history `[A, B]` into `[B, B]`. With this plugin, history stays
 * `[A, B]`. An ignored transition keeps core's replace, which canonicalizes an
 * equivalent URL.
 *
 * Install it after the location plugin. It tracks entry keys under
 * `navigationLocationPlugin`, an index in `history.state` under core's
 * `pushStateLocationPlugin`, and does nothing under any other location
 * service.
 *
 * It wraps the deprecated `router.urlRouter.update`, the location service's
 * protected `_set`, and `router.urlService.sync`.
 *
 * @example
 * ```ts
 * import { UIRouter, servicesPlugin } from '@uirouter/core';
 * import { navigationLocationPlugin } from 'ui-router-navigation-location-plugin';
 * import { locationRollbackPlugin } from 'ui-router-navigation-location-plugin/rollback';
 *
 * const router = new UIRouter();
 * router.plugin(servicesPlugin);
 * router.plugin(navigationLocationPlugin);
 * router.plugin(locationRollbackPlugin);
 * ```
 */
export function locationRollbackPlugin(
  router: UIRouter,
  options: LocationRollbackOptions = {},
): LocationRollbackPlugin {
  const strategy = options.strategy ?? detectStrategy(router);
  const dispose = install(router, strategy);

  return {
    name: 'locationRollback',
    strategy: dispose ? strategy : 'none',
    dispose: () => dispose?.(),
  };
}
