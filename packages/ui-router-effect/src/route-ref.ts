import { Effect, SubscriptionRef } from 'effect';

import {
  snapshotRoute,
  type SnapshotRouter,
  type SnapshotTransition,
} from '@repo/route-snapshot';
import type { DeregisterFn } from '@repo/transition-status';

import type { TypedRouteSnapshot } from './route-types.js';

/** Minimal router surface accepted by {@link routeRef}. */
export interface RouteRefRouter extends SnapshotRouter {
  readonly transitionService: {
    onSuccess(
      criteria: Record<string, never>,
      callback: (transition: SnapshotTransition) => void,
    ): DeregisterFn;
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
