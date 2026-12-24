import type { Effect, Scope, SubscriptionRef } from 'effect';
import type {
  Rejection as CoreRejection,
  Transition as CoreTransition,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type {
  Transition as FloorTransition,
  UIRouter as FloorRouter,
} from '@uirouter/core-floor';
import type {
  Rejection as RuntimeRejection,
  Transition as RuntimeTransition,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';

import {
  errorRef,
  go,
  pendingRef,
  routeRef,
  snapshotRoute,
  stateScope,
  type GoRouter,
  type GoTransition,
  type GoError,
  type RouteRefRouter,
  type RouterRejection,
  type RouteSnapshot,
  type StateScopeRouter,
  type TransitionError,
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

export const coreStateScopeAssignable: Assignable<
  CoreRouter,
  StateScopeRouter
> = true;

export const floorStateScopeAssignable: Assignable<
  FloorRouter,
  StateScopeRouter
> = true;

export const runtimeStateScopeAssignable: Assignable<
  RuntimeRouter,
  StateScopeRouter
> = true;

export const coreGoAssignable: Assignable<CoreRouter, GoRouter> = true;

export const floorGoAssignable: Assignable<FloorRouter, GoRouter> = true;

export const runtimeGoAssignable: Assignable<RuntimeRouter, GoRouter> = true;

export const coreGoTransitionAssignable: Assignable<
  CoreTransition,
  GoTransition
> = true;

export const floorGoTransitionAssignable: Assignable<
  FloorTransition,
  GoTransition
> = true;

export const runtimeGoTransitionAssignable: Assignable<
  RuntimeTransition,
  GoTransition
> = true;

// `go` casts to this private member of both cores; GoTransition doesn't name it.
type IgnoredReason = 'SameAsCurrent' | 'SameAsPending' | undefined;

export const coreIgnoredReasonPinned: Assignable<
  ReturnType<CoreTransition['_ignoredReason']>,
  IgnoredReason
> = true;

export const floorIgnoredReasonPinned: Assignable<
  ReturnType<FloorTransition['_ignoredReason']>,
  IgnoredReason
> = true;

export const runtimeIgnoredReasonPinned: Assignable<
  ReturnType<RuntimeTransition['_ignoredReason']>,
  IgnoredReason
> = true;

declare const coreRouter: CoreRouter;

declare const floorRouter: FloorRouter;

declare const runtimeRouter: RuntimeRouter;

declare const scopedEffect: Effect.Effect<
  void,
  never,
  Scope.Scope | { readonly service: string }
>;

export const coreRoute: SubscriptionRef.SubscriptionRef<RouteSnapshot> =
  routeRef(coreRouter);

export const corePending: SubscriptionRef.SubscriptionRef<
  CoreTransition | undefined
> = pendingRef(coreRouter);

export const coreError: SubscriptionRef.SubscriptionRef<
  CoreRejection | undefined
> = errorRef(coreRouter);

export const coreSnapshot: RouteSnapshot = snapshotRoute(coreRouter);

export const coreGo: Effect.Effect<RouteSnapshot, GoError> = go(
  coreRouter,
  'home',
  { id: '1' },
  { supercede: false, location: 'replace' },
);

export const floorGo: Effect.Effect<RouteSnapshot, GoError> = go(
  floorRouter,
  'home',
  { id: '1' },
  { reload: true },
);

export const runtimeRoute: SubscriptionRef.SubscriptionRef<RouteSnapshot> =
  routeRef(runtimeRouter);

export const runtimePending: SubscriptionRef.SubscriptionRef<
  RuntimeTransition | undefined
> = pendingRef(runtimeRouter);

export const runtimeError: SubscriptionRef.SubscriptionRef<
  RuntimeRejection | undefined
> = errorRef(runtimeRouter);

export const runtimeSnapshot: RouteSnapshot = snapshotRoute(runtimeRouter);

export const coreStateScope: Effect.Effect<
  void,
  never,
  Scope.Scope | { readonly service: string }
> = stateScope(coreRouter, 'a', scopedEffect);

export const floorStateScope: Effect.Effect<
  void,
  never,
  Scope.Scope | { readonly service: string }
> = stateScope(floorRouter, 'a', scopedEffect);

export const runtimeStateScope: Effect.Effect<
  void,
  never,
  Scope.Scope | { readonly service: string }
> = stateScope(runtimeRouter, 'a', scopedEffect);

export const runtimeGo: Effect.Effect<RouteSnapshot, GoError> = go(
  runtimeRouter,
  'home',
  { id: '1' },
  { supercede: false, location: 'replace' },
);

declare const navError: GoError;

export const navRejection: RouterRejection = navError.rejection;

declare const transitionError: TransitionError;

export const transitionErrorCause: unknown = transitionError.cause;
