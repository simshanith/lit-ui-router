import { Effect, type Scope, type SubscriptionRef } from 'effect';
import type {
  Rejection as CoreRejection,
  TargetState as CoreTargetState,
  Transition as CoreTransition,
  UIInjector as CoreUIInjector,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type {
  Transition as FloorTransition,
  UIRouter as FloorRouter,
} from '@uirouter/core-floor';
import type {
  Rejection as RuntimeRejection,
  TargetState as RuntimeTargetState,
  Transition as RuntimeTransition,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';
import type { UIInjector as RuntimeUIInjector } from 'ui-router-runtime/resolves';

import {
  abort,
  errorRef,
  onBefore,
  onEnter,
  onError,
  onExit,
  onFinish,
  onRetain,
  onStart,
  onSuccess,
  pendingRef,
  redirect,
  resolve,
  routeRef,
  snapshotRoute,
  type HookRouter,
  type HookTargetState,
  type HookTransition,
  type ResolveRouter,
  type ResolveTransition,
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

export const coreHookAssignable: Assignable<CoreRouter, HookRouter> = true;

export const floorHookAssignable: Assignable<FloorRouter, HookRouter> = true;

export const runtimeHookAssignable: Assignable<RuntimeRouter, HookRouter> =
  true;

export const coreResolveAssignable: Assignable<CoreRouter, ResolveRouter> =
  true;

export const floorResolveAssignable: Assignable<FloorRouter, ResolveRouter> =
  true;

// With `ui-router-runtime/resolves` imported, `Transition` carries `injector` and `addResolvable`.
export const runtimeResolveAssignable: Assignable<
  RuntimeRouter,
  ResolveRouter
> = true;

export const coreTransitionAssignable: Assignable<
  CoreTransition,
  HookTransition
> = true;

export const floorTransitionAssignable: Assignable<
  FloorTransition,
  HookTransition
> = true;

export const runtimeTransitionAssignable: Assignable<
  RuntimeTransition,
  HookTransition
> = true;

export const coreResolveTransitionAssignable: Assignable<
  CoreTransition,
  ResolveTransition
> = true;

export const floorResolveTransitionAssignable: Assignable<
  FloorTransition,
  ResolveTransition
> = true;

export const runtimeResolveTransitionAssignable: Assignable<
  RuntimeTransition,
  ResolveTransition
> = true;

export const coreTargetAssignable: Assignable<
  CoreTargetState,
  HookTargetState
> = true;

export const runtimeTargetAssignable: Assignable<
  RuntimeTargetState,
  HookTargetState
> = true;

declare const coreRouter: CoreRouter;

declare const runtimeRouter: RuntimeRouter;

declare const coreTarget: CoreTargetState;

declare const runtimeTarget: RuntimeTargetState;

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

export const coreBefore: Effect.Effect<void, never, Scope.Scope> = onBefore(
  coreRouter,
  { to: 'a' },
  (t) => {
    const exact: CoreTransition = t;
    void exact;

    return Effect.succeed(redirect(coreTarget));
  },
);

export const coreStart: Effect.Effect<void, never, Scope.Scope> = onStart(
  coreRouter,
  {},
  (t) => {
    const exact: CoreTransition = t;
    void exact;

    return Effect.succeed(abort());
  },
);

export const coreEnter: Effect.Effect<void, never, Scope.Scope> = onEnter(
  coreRouter,
  { entering: 'a' },
  (t) => {
    const exact: CoreTransition = t;
    void exact;

    return Effect.void;
  },
);

export const coreRetain: Effect.Effect<void, never, Scope.Scope> = onRetain(
  coreRouter,
  { retained: 'a' },
  () => Effect.void,
);

export const coreExit: Effect.Effect<void, never, Scope.Scope> = onExit(
  coreRouter,
  { exiting: 'a' },
  () => Effect.void,
);

export const coreFinish: Effect.Effect<void, never, Scope.Scope> = onFinish(
  coreRouter,
  {},
  () => Effect.void,
);

export const coreSuccess: Effect.Effect<void, never, Scope.Scope> = onSuccess(
  coreRouter,
  {},
  (t) => {
    const exact: CoreTransition = t;
    void exact;

    return Effect.void;
  },
);

export const coreOnError: Effect.Effect<void, never, Scope.Scope> = onError(
  coreRouter,
  {},
  (t) => {
    const exact: CoreTransition = t;
    void exact;

    return Effect.void;
  },
);

export const coreResolve: Effect.Effect<void, never, Scope.Scope> = resolve(
  coreRouter,
  'a',
  'data',
  (t, injector) => {
    const exactT: CoreTransition = t;
    const exactI: CoreUIInjector = injector;
    void exactT;
    void exactI;

    return Effect.succeed('ok');
  },
  { deps: ['other'], policy: { when: 'EAGER', async: 'NOWAIT' } },
);

export const runtimeBefore: Effect.Effect<void, never, Scope.Scope> = onBefore(
  runtimeRouter,
  { to: 'a' },
  (t) => {
    const exact: RuntimeTransition = t;
    void exact;

    return Effect.succeed(redirect(runtimeTarget));
  },
);

export const runtimeStart: Effect.Effect<void, never, Scope.Scope> = onStart(
  runtimeRouter,
  {},
  (t) => {
    const exact: RuntimeTransition = t;
    void exact;

    return Effect.succeed(abort());
  },
);

export const runtimeEnter: Effect.Effect<void, never, Scope.Scope> = onEnter(
  runtimeRouter,
  { entering: 'a' },
  (t) => {
    const exact: RuntimeTransition = t;
    void exact;

    return Effect.void;
  },
);

export const runtimeRetain: Effect.Effect<void, never, Scope.Scope> = onRetain(
  runtimeRouter,
  { retained: 'a' },
  () => Effect.void,
);

export const runtimeExit: Effect.Effect<void, never, Scope.Scope> = onExit(
  runtimeRouter,
  { exiting: 'a' },
  () => Effect.void,
);

export const runtimeFinish: Effect.Effect<void, never, Scope.Scope> = onFinish(
  runtimeRouter,
  {},
  () => Effect.void,
);

export const runtimeSuccess: Effect.Effect<void, never, Scope.Scope> =
  onSuccess(runtimeRouter, {}, (t) => {
    const exact: RuntimeTransition = t;
    void exact;

    return Effect.void;
  });

export const runtimeOnError: Effect.Effect<void, never, Scope.Scope> = onError(
  runtimeRouter,
  {},
  (t) => {
    const exact: RuntimeTransition = t;
    void exact;

    return Effect.void;
  },
);

export const runtimeResolve: Effect.Effect<void, never, Scope.Scope> = resolve(
  runtimeRouter,
  'a',
  'data',
  (t, injector) => {
    const exactT: RuntimeTransition = t;
    const exactI: RuntimeUIInjector = injector;
    void exactT;
    void exactI;

    return Effect.succeed('ok');
  },
  { deps: ['other'], policy: { when: 'EAGER', async: 'NOWAIT' } },
);
