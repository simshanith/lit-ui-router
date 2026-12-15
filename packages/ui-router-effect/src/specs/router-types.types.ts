import type { SubscriptionRef } from 'effect';
import type {
  Rejection as CoreRejection,
  Transition as CoreTransition,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type { UIRouter as FloorRouter } from '@uirouter/core-floor';
import type {
  Rejection as RuntimeRejection,
  Transition as RuntimeTransition,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';

import {
  errorRef,
  pendingRef,
  routeRef,
  snapshotRoute,
  type RouteRefRouter,
  type RouteSnapshot,
  type TransitionStatusRouter,
} from '../index.js';

type Assignable<From, To> = [From] extends [To] ? true : false;

export const coreRouteAssignable: Assignable<CoreRouter, RouteRefRouter> = true;

export const floorRouteAssignable: Assignable<FloorRouter, RouteRefRouter> =
  true;

export const floorStatusAssignable: Assignable<
  FloorRouter,
  TransitionStatusRouter
> = true;

export const runtimeRouteAssignable: Assignable<RuntimeRouter, RouteRefRouter> =
  true;

export const coreStatusAssignable: Assignable<
  CoreRouter,
  TransitionStatusRouter
> = true;

export const runtimeStatusAssignable: Assignable<
  RuntimeRouter,
  TransitionStatusRouter
> = true;

declare const coreRouter: CoreRouter;

declare const runtimeRouter: RuntimeRouter;

export const coreRoute: SubscriptionRef.SubscriptionRef<RouteSnapshot> =
  routeRef(coreRouter);

export const corePending: SubscriptionRef.SubscriptionRef<
  CoreTransition | undefined
> = pendingRef(coreRouter);

export const coreError: SubscriptionRef.SubscriptionRef<
  CoreRejection | undefined
> = errorRef(coreRouter);

export const coreSnapshot: RouteSnapshot = snapshotRoute(coreRouter);

export const runtimeRoute: SubscriptionRef.SubscriptionRef<RouteSnapshot> =
  routeRef(runtimeRouter);

export const runtimePending: SubscriptionRef.SubscriptionRef<
  RuntimeTransition | undefined
> = pendingRef(runtimeRouter);

export const runtimeError: SubscriptionRef.SubscriptionRef<
  RuntimeRejection | undefined
> = errorRef(runtimeRouter);

export const runtimeSnapshot: RouteSnapshot = snapshotRoute(runtimeRouter);
