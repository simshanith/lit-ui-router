import { Effect, SubscriptionRef } from 'effect';
import { UIRouter, type Rejection, type Transition } from 'ui-router-runtime';
import {
  errorRef,
  pendingRef,
  routeRef,
  snapshotRoute,
  type RouteRefRouter,
  type RouteSnapshot,
  type TransitionStatusRouter,
  type TypedRouteSnapshot,
} from 'ui-router-effect';

const router = new UIRouter();

export const refRouter: RouteRefRouter = router;

export const statusRouter: TransitionStatusRouter = router;

export const route: SubscriptionRef.SubscriptionRef<TypedRouteSnapshot> =
  routeRef(router);

// Typed by the router: the runtime's own Transition and Rejection.
export const pending: SubscriptionRef.SubscriptionRef<Transition | undefined> =
  pendingRef(router);

export const error: SubscriptionRef.SubscriptionRef<Rejection | undefined> =
  errorRef(router);

const now: RouteSnapshot = snapshotRoute(router);

export const inAdmin: boolean = now.includes('admin.**', { id: '1' });

export const name: Effect.Effect<string | undefined> = SubscriptionRef.get(
  route,
).pipe(Effect.map((snapshot) => snapshot.current?.name));
