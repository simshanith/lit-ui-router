import { Effect, SubscriptionRef } from 'effect';

import { snapshotRoute, type SnapshotRouter } from '@repo/route-snapshot';
import type { RouterDeregisterFn, RouterTransition } from '@repo/router-types';

import type { TypedRouteSnapshot } from './route-types.js';

/** The router surface {@link routeRef} reads; both cores' `UIRouter` satisfies it. */
export interface RouteRefRouter extends SnapshotRouter {
  /** The router's transition service, to hook each successful transition. */
  readonly transitionService: {
    /** Registers a hook that runs after each transition succeeds. */
    onSuccess(
      criteria: Record<string, never>,
      callback: (transition: RouterTransition) => void,
    ): RouterDeregisterFn;
  };
}

const routeRefs = new WeakMap<
  RouteRefRouter,
  SubscriptionRef.SubscriptionRef<TypedRouteSnapshot>
>();

/**
 * The route ref for a router — one per router instance, attached lazily.
 *
 * No plugin and no router-configuration wiring: the first caller creates the
 * ref and registers the single `onSuccess` hook that feeds it, and both live
 * as long as the router does. `onSuccess` is the only hook a later transition
 * cannot supersede, so every value the ref ever holds is a settled route.
 * The hook has priority 0: an `onSuccess` hook with a higher priority, or one
 * registered before the ref, still reads the previous route.
 * Its snapshot is typed by `RouteTypes` when a registry fills it in.
 */
export function routeRef(
  router: RouteRefRouter,
): SubscriptionRef.SubscriptionRef<TypedRouteSnapshot> {
  const existing = routeRefs.get(router);

  if (existing) return existing;
  const ref = Effect.runSync(SubscriptionRef.make(snapshotRoute(router)));
  routeRefs.set(router, ref);
  router.transitionService.onSuccess({}, (transition) => {
    Effect.runSync(SubscriptionRef.set(ref, snapshotRoute(router, transition)));
  });

  return ref;
}
