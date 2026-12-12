import { Effect, SubscriptionRef } from 'effect';
import { UIRouter } from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import {
  errorRef,
  pendingRef,
  routeRef,
  snapshotRoute,
  type RouteSnapshot,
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
