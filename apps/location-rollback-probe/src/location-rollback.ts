/// <reference types="@types/dom-navigation" />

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

/** Key under which the wrapper keeps its entry index in `history.state`. */
export const ROLLBACK_INDEX_KEY = '__uiRouterRollbackIndex';

// SAFETY: @uirouter/core types `root` as `any`; it is the global object in browsers.
const globalRoot = root as typeof globalThis;

const NAVIGATION_PLUGIN_NAME = 'vanilla.navigationLocation';

/** Identifies one session history entry, and moves to it. */
interface EntryTracker<Mark> {
  /** The current entry, or `undefined` when it can't be identified. */
  mark(): Mark | undefined;
  isCurrent(mark: Mark): boolean;
  /** Starts a traversal to `mark`; `false` when it can't. */
  traverseTo(mark: Mark): boolean;
  dispose(): void;
}

/** Which tracker the wrapper picked for the router's location service. */
export type RollbackStrategy = 'history' | 'navigation' | 'none';

/** The plugin object {@link locationRollbackPlugin} returns. */
export interface LocationRollbackPlugin extends UIRouterPlugin {
  strategy: RollbackStrategy;
}

/** Options for {@link locationRollbackPlugin}. */
export interface LocationRollbackOptions {
  /** Force a strategy instead of detecting it from the location service. */
  strategy?: RollbackStrategy;
}

// App keys pass through untouched; only the index is read.
const StampedState = v.looseObject({
  [ROLLBACK_INDEX_KEY]: v.optional(v.number()),
});

type StampedState = v.InferOutput<typeof StampedState>;

const EntryState = v.nullable(StampedState);

type EntryState = v.InferOutput<typeof EntryState>;

// `undefined` is state the wrapper can't namespace, such as a primitive; it is left alone.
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

// History API: popstate carries no direction, so each entry the service writes carries a relative index.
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
    const base = replace ? (entryState(history) ?? null) : state;

    originalSet.call(this, stamp(base, index), title, url, replace);

    if (indexNow() === index) last = index;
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

      if (current === undefined || current === mark) return false;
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

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection reason is untyped; only its name is read
const ignoreAbort = (error: unknown): void => {
  if (!(error instanceof Error && error.name === 'AbortError')) throw error;
};

// Navigation API: entries carry stable keys, so the entry to return to is named directly.
function navigationTracker(navigation: Navigation): EntryTracker<string> {
  return {
    mark: () => navigation.currentEntry?.key,
    isCurrent: (mark) => navigation.currentEntry?.key === mark,
    traverseTo(mark) {
      if (!navigation.entries().some((entry) => entry.key === mark)) {
        return false;
      }

      const { committed, finished } = navigation.traverseTo(mark);

      // A navigation that supersedes the rollback aborts it; nothing else awaits these.
      void committed?.catch(ignoreAbort);
      void finished?.catch(ignoreAbort);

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
  // A rollback traversal a newer navigation overtook, and the entry to return to if it still lands.
  let stale: { mark: Mark; returnTo: Mark | undefined } | undefined;

  // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
  const stopWatching = router.transitionService.onError({}, (transition) => {
    rejected = transition;
  }) as () => void;

  urlRouter.update = function (read?: boolean) {
    if (read) {
      originalUpdate.call(this, read);
      committed = tracker.mark();
      stale = undefined;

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
    pending = { mark: committed };

    if (!tracker.traverseTo(committed)) {
      pending = undefined;
      originalUpdate.call(this);
    }
  };

  // The traversal lands on the committed entry, whose state the router already holds.
  urlService.sync = function (event) {
    if (pending && tracker.isCurrent(pending.mark)) {
      pending = undefined;

      return;
    }

    // The History API can't cancel a queued traversal, so an overtaken rollback that still lands is undone.
    if (
      stale &&
      tracker.isCurrent(stale.mark) &&
      stale.returnTo !== undefined
    ) {
      const { returnTo } = stale;
      stale = undefined;
      pending = { mark: returnTo };

      if (tracker.traverseTo(returnTo)) return;

      pending = undefined;
    }

    if (pending) stale = { mark: pending.mark, returnTo: tracker.mark() };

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
 * Turns core's URL rollback after a rejected URL-sourced transition into a
 * history traversal back to the last committed entry, instead of a replace
 * of the entry the browser landed on.
 *
 * Install after the location plugin. A no-op for location services it can't
 * track (memory, hash).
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
