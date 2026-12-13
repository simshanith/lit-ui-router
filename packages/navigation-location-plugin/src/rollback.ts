import type {
  RejectType,
  Transition,
  UIRouter,
  UIRouterPlugin,
} from '@uirouter/core';

const globalRoot = globalThis;

// Matches navigationLocationPlugin's name; importing it would bundle the whole service into this entry.
const NAVIGATION_PLUGIN_NAME = 'vanilla.navigationLocation';

// Core's pushStateLocationPlugin name.
const PUSH_STATE_PLUGIN_NAME = 'vanilla.pushStateLocation';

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
  transition.originalTransition().options().source === 'url';

// One rollback traversal; it travels as the traversal's navigate `info`, so only it can claim its landing.
interface Attempt {
  key: string;
  // A newer navigation synced before the traversal landed.
  overtaken: boolean;
}

function wrapRouter(router: UIRouter, navigation: Navigation): () => void {
  // oxlint-disable-next-line typescript/no-deprecated -- update() exists only on UrlRouter; UrlService has no rollback seam
  const { urlRouter, urlService } = router;
  const originalUpdate = urlRouter.update;
  const originalSync = urlService.sync;
  const currentKey = () => navigation.currentEntry?.key;
  const isCurrent = (key: string) => currentKey() === key;
  const attempts = new WeakSet<Attempt>();
  let committed = currentKey();
  let rejected: Transition | undefined;

  // The rollback traversal no newer navigation has synced over yet.
  let pending: Attempt | undefined;

  // The rollback traversal now navigating, and the entry the user is on as it leaves.
  let landing: { attempt: Attempt; from: string | undefined } | undefined;

  const onNavigate = (event: NavigateEvent): void => {
    // SAFETY: membership is by identity, and a non-object is never a member.
    const attempt = event.info as Attempt;

    landing = attempts.has(attempt)
      ? { attempt, from: currentKey() }
      : undefined;
  };

  const fail =
    (attempt: Attempt) =>
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection reason is untyped
    (error: unknown): void => {
      const unanswered = pending === attempt;

      if (unanswered) pending = undefined;

      if (landing?.attempt === attempt) landing = undefined;

      if (isAbortError(error)) return;

      // A refused traversal never lands, so with no newer navigation the URL is still the rejected one.
      if (unanswered) originalUpdate.call(urlRouter);

      router.stateService.defaultErrorHandler()(error);
    };

  // Starts a traversal to `key`; `false` when the entry is gone.
  const traverseTo = (attempt: Attempt): boolean => {
    if (!navigation.entries().some((entry) => entry.key === attempt.key)) {
      return false;
    }

    attempts.add(attempt);

    const { committed, finished } = navigation.traverseTo(attempt.key, {
      info: attempt,
    });

    void committed?.then(() => {
      if (pending === attempt) pending = undefined;
    }, fail(attempt));

    // finished rejects with committed's reason, or with an intercept handler's, which navigateerror reports.
    void finished?.catch(() => undefined);

    return true;
  };

  const rollBack = (key: string): boolean => {
    const attempt: Attempt = { key, overtaken: false };

    // Set before traversing: a navigation started from inside traverseTo() must overtake it.
    pending = attempt;

    if (traverseTo(attempt)) return true;

    pending = undefined;

    return false;
  };

  // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
  const stopWatching = router.transitionService.onError({}, (transition) => {
    rejected = transition;
  }) as () => void;

  navigation.addEventListener('navigate', onNavigate);

  urlRouter.update = function (read?: boolean) {
    if (read) {
      originalUpdate.call(this, read);
      committed = currentKey();

      return;
    }

    const transition = rejected;
    rejected = undefined;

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

      // The router already holds the state of the entry it rolled back to.
      if (!arrival.attempt.overtaken) return;

      // The user moved on before it landed, so it returns to where they were.
      if (arrival.from !== undefined && rollBack(arrival.from)) return;
    }

    if (pending) pending.overtaken = true;

    pending = undefined;
    originalSync.call(this, event);
  };

  return () => {
    stopWatching();
    navigation.removeEventListener('navigate', onNavigate);
    urlRouter.update = originalUpdate;
    urlService.sync = originalSync;
  };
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
 * Install it after the location plugin. It tracks Navigation API entry keys
 * under `navigationLocationPlugin` and core's `pushStateLocationPlugin`, and
 * leaves `history.state` alone. Without the Navigation API, or under any other
 * location service, it is a no-op and the returned plugin's `strategy` is
 * `'none'`. Detection reads the location plugin by name, so when you install a
 * push-state service yourself or through a subclass, pass
 * `{ strategy: 'navigation' }` to skip it.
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
  const navigation = globalRoot.navigation;
  const requested = options.strategy ?? detectStrategy(router);

  const dispose =
    requested === 'navigation' && navigation
      ? wrapRouter(router, navigation)
      : undefined;

  return {
    name: 'locationRollback',
    strategy: dispose ? 'navigation' : 'none',
    dispose: () => dispose?.(),
  };
}
