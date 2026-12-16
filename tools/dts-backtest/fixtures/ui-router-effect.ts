import { Effect, Scope, SubscriptionRef } from 'effect';
import { UIRouter } from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import {
  errorRef,
  pendingRef,
  routeRef,
  snapshotRoute,
  stateScope,
  type RouteSnapshot,
  type StateScopeRouter,
} from 'ui-router-effect';

const router = new UIRouter();

const runtimeRouter = new RuntimeRouter();

const ref: SubscriptionRef.SubscriptionRef<RouteSnapshot> = routeRef(router);

export const runtimeRoute: SubscriptionRef.SubscriptionRef<RouteSnapshot> =
  routeRef(runtimeRouter);

export const runtimePending = pendingRef(runtimeRouter);

export const runtimeError = errorRef(runtimeRouter);

const now: RouteSnapshot = snapshotRoute(router);

export const runtimeNow: RouteSnapshot = snapshotRoute(runtimeRouter);

export const inAdmin: boolean = now.includes('admin.**', { id: '1' });

export const current: Effect.Effect<RouteSnapshot> = SubscriptionRef.get(ref);

export const name: Effect.Effect<string | undefined> = current.pipe(
  Effect.map((route) => route.current?.name),
);

export const coreScopeRouter: StateScopeRouter = router;

export const runtimeScopeRouter: StateScopeRouter = runtimeRouter;

export const coreScope: Effect.Effect<void, never, Scope.Scope> = stateScope(
  router,
  'admin',
  Effect.void,
);

export const runtimeScope: Effect.Effect<void, never, Scope.Scope> = stateScope(
  runtimeRouter,
  'admin',
  Effect.void,
);
