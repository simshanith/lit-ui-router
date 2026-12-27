import type {
  RejectType,
  Transition,
  UIRouter,
  UIRouterPlugin,
} from '@uirouter/core';

import { firstTransition } from './first-transition.js';

const globalRoot = globalThis;

// Matches navigationLocationPlugin's name; importing it would bundle the whole service into this entry.
const NAVIGATION_PLUGIN_NAME = 'vanilla.navigationLocation';

// Core's pushStateLocationPlugin name.
const PUSH_STATE_PLUGIN_NAME = 'vanilla.pushStateLocation';

// How long a rollback traversal overtaken by a push before its navigate event may stay unsettled before treating it as dropped by Firefox (#2741).
const WATCHDOG_MS = 500;

// SAFETY: core's RejectType.ABORTED is 3; swap for the shared RejectType mirror (#2684) and rejection helper (#2695) once they land.
const REJECT_TYPE_ABORTED = 3 as RejectType.ABORTED;

/**
 * How {@link locationRollbackPlugin} tracks session history entries:
 *
 * - `'navigation'`: Navigation API entry keys, under
 *   `navigationLocationPlugin` or core's `pushStateLocationPlugin`.
 * - `'none'`: nothing; core's rollback stands. Resolved without the
 *   Navigation API, or under any other location plugin.
 */
export type RollbackStrategy = 'navigation' | 'none';

/** The plugin object {@link locationRollbackPlugin} returns. */
export interface LocationRollbackPlugin extends UIRouterPlugin {
  /** The strategy in effect; `'none'` when the plugin is a no-op. */
  readonly strategy: RollbackStrategy;
}

/** Options for {@link locationRollbackPlugin}. */
export interface LocationRollbackOptions {
  /**
   * Force a strategy instead of detecting it from the router's location
   * plugin, such as `'navigation'` for a push-state service you install
   * yourself or through a subclass. `'navigation'` still resolves `'none'`
   * without the Navigation API.
   */
  strategy?: RollbackStrategy;
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection reason is untyped; only its name is read
const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AbortError';

// Same-document pushState and replaceState entries carry Navigation API keys too, so one strategy serves both services.
function detectStrategy(router: UIRouter): RollbackStrategy {
  if (!globalRoot.navigation) return 'none';

  const service = router.locationService;

  // SAFETY: a location plugin's object carries the service it installed.
  const installed = (name: string) =>
    (
      router.getPlugin(name) as
        | (UIRouterPlugin & { service?: object })
        | undefined
    )?.service === service;

  return installed(NAVIGATION_PLUGIN_NAME) || installed(PUSH_STATE_PLUGIN_NAME)
    ? 'navigation'
    : 'none';
}

// A URL-sourced transition a guard aborted, as opposed to an ignored one, which core's replace canonicalizes.
const isRejectedUrlSync = (transition: Transition | undefined): boolean =>
  // Core normalizes every transition error to a Rejection, so its numeric type is the whole check.
  transition?.error().type === REJECT_TYPE_ABORTED &&
  firstTransition(transition).options().source === 'url';

// One rollback traversal; it travels as the traversal's navigate `info`, so only it can claim its landing.
interface Attempt {
  key: string;
  // A newer navigation synced before the traversal landed.
  overtaken: boolean;
  // Armed when a push arrives before the traversal's navigate event; firing treats it as dropped.
  watchdog?: ReturnType<typeof setTimeout>;
  // True until this attempt's own navigate event fires; Firefox drops an overtaken traversal when pushed before then.
  fresh: boolean;
}

const PLUGIN_NAME = 'locationRollback';

// Installs that are still live; core keeps a disposed plugin in getPlugin().
const live = new WeakSet();

function wrapRouter(router: UIRouter, navigation: Navigation): () => void {
  // oxlint-disable-next-line typescript/no-deprecated -- update() exists only on UrlRouter; UrlService has no rollback seam
  const { urlRouter, urlService } = router;
  const originalUpdate = urlRouter.update;
  const originalSync = urlService.sync;
  const currentKey = () => navigation.currentEntry?.key;
  const isCurrent = (key: string) => currentKey() === key;
  const attempts = new WeakSet<Attempt>();
  // The browser reuses a queued traversal to the same entry and drops the newer call's info.
  const inFlight = new Map<string, Attempt>();
  // Firefox returns a dropped traversal's promises for every traverseTo() to its entry, until a history traversal lands there.
  const dead = new Set<string>();
  let committed = currentKey();
  let committedUrl = navigation.currentEntry?.url;
  let rejected: Transition | undefined;
  let disposed = false;
  // A success during a rollback traversal skipped core's read of a URL that is about to change.
  let stale = false;

  // The rollback traversal no newer navigation has synced over yet.
  let pending: Attempt | undefined;

  // The rollback traversal now navigating, and the entry the user is on as it leaves.
  let landing: { attempt: Attempt; from: string | undefined } | undefined;

  const onNavigate = (event: NavigateEvent): void => {
    // SAFETY: membership is by identity, and a non-object is never a member.
    const attempt = event.info as Attempt;

    if (attempts.has(attempt)) {
      attempt.fresh = false;
      landing = { attempt, from: currentKey() };

      return;
    }

    landing = undefined;

    if (event.navigationType !== 'push') return;

    for (const other of inFlight.values()) {
      if (other.fresh) {
        other.watchdog ??= setTimeout(() => expire(other), WATCHDOG_MS);
      }
    }
  };

  // Moving between entries with the same URL starts no transition, so read() never updates committed.
  const syncCommitted = (): void => {
    const entry = navigation.currentEntry;

    if (!pending && !landing && entry && entry.url === committedUrl) {
      committed = entry.key;
    }
  };

  // Core's read, held while a rollback traversal is in flight: the URL then is the one it is leaving.
  const read = (): void => {
    const flight = pending ?? landing?.attempt;

    rejected = undefined;
    stale = flight !== undefined;

    if (flight) {
      committed = flight.key;
      committedUrl = navigation
        .entries()
        .find((entry) => entry.key === flight.key)?.url;

      return;
    }

    originalUpdate.call(urlRouter, true);
    committed = currentKey();
    committedUrl = navigation.currentEntry?.url;
  };

  const retire = (attempt: Attempt): void => {
    clearTimeout(attempt.watchdog);
    attempt.watchdog = undefined;

    if (inFlight.get(attempt.key) === attempt) inFlight.delete(attempt.key);
  };

  // A traversal that never lands leaves the rejected URL in place unless a newer navigation took over.
  const answer = (attempt: Attempt): void => {
    if (pending !== attempt) return;

    pending = undefined;
    originalUpdate.call(urlRouter);
    read();
  };

  const settled = (attempt: Attempt): void => {
    clearTimeout(attempt.watchdog);
    attempt.watchdog = undefined;
    dead.delete(attempt.key);
  };

  const fail =
    (attempt: Attempt) =>
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection reason is untyped
    (error: unknown): void => {
      settled(attempt);

      if (disposed || !attempts.has(attempt)) return;

      if (landing?.attempt === attempt) landing = undefined;

      retire(attempt);

      if (isAbortError(error)) {
        if (pending === attempt) pending = undefined;

        return;
      }

      answer(attempt);
      router.stateService.defaultErrorHandler()(error);
    };

  // Firefox drops a traversal a push before its navigate event overtakes, then hands its info to the next history traversal to that entry.
  const expire = (attempt: Attempt): void => {
    retire(attempt);
    attempts.delete(attempt);
    dead.add(attempt.key);
    answer(attempt);
  };

  // Starts a traversal to `key`; `false` when the entry is gone.
  const traverseTo = (attempt: Attempt): boolean => {
    if (
      dead.has(attempt.key) ||
      !navigation.entries().some((entry) => entry.key === attempt.key)
    ) {
      return false;
    }

    attempts.add(attempt);

    const { committed, finished } = navigation.traverseTo(attempt.key, {
      info: attempt,
    });

    void committed?.then(() => {
      settled(attempt);

      if (pending === attempt) pending = undefined;
    }, fail(attempt));

    // finished rejects with committed's reason, or with an intercept handler's, which navigateerror reports.
    void finished?.catch(() => undefined);

    return true;
  };

  const rollBack = (key: string): boolean => {
    const attempt: Attempt = inFlight.get(key) ?? {
      key,
      overtaken: false,
      fresh: true,
    };

    attempt.overtaken = false;
    attempt.fresh = true;
    inFlight.set(key, attempt);
    // Set before traversing: a navigation started from inside traverseTo() must overtake it.
    pending = attempt;

    if (traverseTo(attempt)) return true;

    pending = undefined;
    retire(attempt);

    return false;
  };

  // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
  const stopWatching = router.transitionService.onError({}, (transition) => {
    rejected = transition;
  }) as () => void;

  navigation.addEventListener('navigate', onNavigate);
  navigation.addEventListener('currententrychange', syncCommitted);

  urlRouter.update = function (reading?: boolean) {
    if (reading) {
      read();

      return;
    }

    const transition = rejected;
    rejected = undefined;

    // The navigation that overtook a rollback was rejected too, after its late landing: the user belongs where it landed.
    if (
      committed !== undefined &&
      isRejectedUrlSync(transition) &&
      isCurrent(committed)
    ) {
      if (landing?.attempt.key === committed) landing.attempt.overtaken = false;
      else if (pending && pending.key !== committed) {
        pending.overtaken = true;
        pending = undefined;
      }
    }

    if (
      committed === undefined ||
      !isRejectedUrlSync(transition) ||
      isCurrent(committed) ||
      !rollBack(committed)
    ) {
      originalUpdate.call(this);
    }
  };

  urlService.sync = function (event) {
    const arrival = landing;
    landing = undefined;

    if (arrival && isCurrent(arrival.attempt.key)) {
      if (pending === arrival.attempt) pending = undefined;

      retire(arrival.attempt);

      // The router already holds the state of the entry it rolled back to.
      if (!arrival.attempt.overtaken) {
        if (stale) read();

        return;
      }

      // The user moved on before it landed, so it returns to where they were.
      if (arrival.from !== undefined && rollBack(arrival.from)) return;
    }

    if (pending) pending.overtaken = true;

    pending = undefined;
    originalSync.call(this, event);
    syncCommitted();
  };

  return () => {
    disposed = true;

    for (const attempt of inFlight.values()) retire(attempt);

    stopWatching();
    navigation.removeEventListener('navigate', onNavigate);
    navigation.removeEventListener('currententrychange', syncCommitted);
    urlRouter.update = originalUpdate;
    urlService.sync = originalSync;
  };
}

/**
 * Rolls back a rejected URL change by traversing history to the last committed
 * entry, instead of letting core replace the entry the browser landed on.
 *
 * When a guard aborts a transition that came from a same-document URL change,
 * `@uirouter/core` puts the last good URL back by replacing the current entry:
 * a rejected back turns history `[A, B]` into `[B, B]`. With this plugin,
 * history stays `[A, B]`. An ignored transition keeps core's replace, which
 * canonicalizes an equivalent URL.
 *
 * Install it after the location plugin. It tracks Navigation API entry keys
 * under `navigationLocationPlugin` and core's `pushStateLocationPlugin`, and
 * leaves `history.state` alone. Without the Navigation API, or under any other
 * location service, it is a no-op and the returned plugin's `strategy` is
 * `'none'`. Detection reads the location plugin by name, so when you install a
 * push-state service yourself or through a subclass, pass
 * `{ strategy: 'navigation' }` to skip it.
 *
 * It registers as `'locationRollback'`. Installing it again while a
 * `'navigation'` install is live returns that plugin and ignores the new
 * options; a `'none'` install, such as one made before the location plugin, is
 * replaced.
 *
 * A newer navigation that overtakes a rollback traversal wins: when the
 * traversal still lands, the plugin traverses back to the entry that
 * navigation left you on. When the browser refuses a rollback traversal for
 * any other reason, the error goes to
 * `router.stateService.defaultErrorHandler()` and core's replace puts the last
 * good URL back.
 *
 * Firefox never lands or settles a rollback traversal overtaken by a push
 * before its `navigate` event fires. In every engine, half a second after such
 * an overtake, the plugin treats the traversal as dropped: if no newer
 * navigation took over, core's replace puts the last good URL back, and
 * rollbacks to that entry use core's replace until a history traversal lands
 * there. Chromium and WebKit fire the traversal's own `navigate` event before
 * that timer, even across a long main-thread stall; if the timer ran first, the
 * late landing would count as a plain traversal and leave you on the
 * rolled-back entry. Firefox hands the dropped traversal's `info` to the next
 * traversal to that entry, so a back or forward there within that half second
 * is taken for the late landing and bounced to the entry the newer navigation
 * left you on.
 *
 * The traversal's navigate `info` is the plugin's own, not a
 * `UIRouterNavigateInfo`, so under `navigationLocationPlugin`'s
 * `interceptTraverse` your function runs for it, and its `handler` receives
 * `undefined`: the landing starts no transition.
 *
 * It wraps the deprecated `router.urlRouter.update` and
 * `router.urlService.sync`.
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
  // SAFETY: only this factory registers under PLUGIN_NAME, and live holds only its plugins.
  const installed = router.getPlugin(PLUGIN_NAME) as
    | LocationRollbackPlugin
    | undefined;

  if (installed && live.has(installed)) {
    if (installed.strategy === 'navigation') return installed;

    // A no-op install, such as one made before the location plugin, gives way to this one.
    live.delete(installed);
  }

  const navigation = globalRoot.navigation;
  const requested = options.strategy ?? detectStrategy(router);

  const unwrap =
    requested === 'navigation' && navigation
      ? wrapRouter(router, navigation)
      : undefined;

  const plugin: LocationRollbackPlugin = {
    name: PLUGIN_NAME,
    strategy: unwrap ? 'navigation' : 'none',
    dispose: () => {
      if (!live.delete(plugin)) return;

      unwrap?.();
    },
  };

  live.add(plugin);

  return plugin;
}
