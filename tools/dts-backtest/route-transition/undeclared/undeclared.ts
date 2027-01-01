import { type SubscriptionRef } from 'effect';
import {
  routeRef,
  type RouteRefRouter,
  type RouteSnapshot,
  type TypedRouteSnapshot,
} from 'ui-router-effect';

type Equal<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

// Nothing fills in RouteTypes here, so the snapshot is the structural one.
export const snapshot: Equal<TypedRouteSnapshot, RouteSnapshot> = true;

export const ref = (
  router: RouteRefRouter,
): SubscriptionRef.SubscriptionRef<RouteSnapshot> => routeRef(router);
