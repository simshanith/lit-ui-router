import type { SubscriptionRef } from 'effect';
import type { UIRouter as CoreRouter } from '@uirouter/core';
import type { UIRouter as RuntimeRouter } from 'ui-router-runtime';

import {
  errorRef,
  pendingRef,
  routeRef,
  snapshotRoute,
  type RouteRefRouter,
  type RouteSnapshot,
  type StatusTransition,
  type TransitionRejection,
  type TransitionStatusRouter,
} from '../index.js';

type Assignable<From, To> = [From] extends [To] ? true : false;

export const coreRouteAssignable: Assignable<CoreRouter, RouteRefRouter> = true;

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
  StatusTransition | undefined
> = pendingRef(coreRouter);

export const coreError: SubscriptionRef.SubscriptionRef<
  TransitionRejection | undefined
> = errorRef(coreRouter);

export const coreSnapshot: RouteSnapshot = snapshotRoute(coreRouter);

export const runtimeRoute: SubscriptionRef.SubscriptionRef<RouteSnapshot> =
  routeRef(runtimeRouter);

export const runtimePending: SubscriptionRef.SubscriptionRef<
  StatusTransition | undefined
> = pendingRef(runtimeRouter);

export const runtimeError: SubscriptionRef.SubscriptionRef<
  TransitionRejection | undefined
> = errorRef(runtimeRouter);

export const runtimeSnapshot: RouteSnapshot = snapshotRoute(runtimeRouter);
