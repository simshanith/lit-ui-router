import { type Cause, Effect, type Scope, type SubscriptionRef } from 'effect';
import type {
  Rejection as CoreRejection,
  StateDeclaration as CoreStateDeclaration,
  TargetState as CoreTargetState,
  Transition as CoreTransition,
  UIInjector as CoreUIInjector,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type {
  StateDeclaration as FloorStateDeclaration,
  Transition as FloorTransition,
  UIRouter as FloorRouter,
} from '@uirouter/core-floor';
import type {
  Rejection as RuntimeRejection,
  StateDeclaration as RuntimeStateDeclaration,
  TargetState as RuntimeTargetState,
  Transition as RuntimeTransition,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';
import type { UIInjector as RuntimeUIInjector } from 'ui-router-runtime/resolves';

import {
  abort,
  causeOf,
  clearError,
  declaredResolves,
  effectResolve,
  errorRef,
  go,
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
  stateScope,
  type GoRouter,
  type GoTransition,
  type GoError,
  type HookRouter,
  type HookTargetState,
  type HookTransition,
  type ResolveLiteral,
  type ResolveRouter,
  type ResolveTransition,
  type RouteRefRouter,
  type RouterRejection,
  type RouteSnapshot,
  type StateScopeRouter,
  type TransitionError,
  type TransitionStatusRouter,
  type TypedRouteSnapshot,
} from '../index.js';

type Assignable<From, To> = [From] extends [To] ? true : false;

type Equal<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

// `RouteTypes` is empty here; `tools/dts-backtest/route-transition` fills it in.
export const undeclaredSnapshot: Equal<TypedRouteSnapshot, RouteSnapshot> =
  true;

export const coreRouteAssignable: Assignable<CoreRouter, RouteRefRouter> = true;

export const floorRouteAssignable: Assignable<FloorRouter, RouteRefRouter> =
  true;

export const floorStatusAssignable: Assignable<
  FloorRouter,
  TransitionStatusRouter
> = true;

export const runtimeRouteAssignable: Assignable<RuntimeRouter, RouteRefRouter> =
  true;

/** What `errorRef` reads for a failure from before its first use. */
interface RecordsStarted {
  readonly globals: {
    readonly transitionHistory: {
      peekTail(): CoreTransition | RuntimeTransition | undefined;
    };
  };
}

export const coreRecordsStarted: Assignable<CoreRouter, RecordsStarted> = true;

export const floorRecordsStarted: Assignable<
  FloorRouter['globals']['transitionHistory'],
  { peekTail(): FloorTransition | undefined }
> = true;

export const runtimeRecordsStarted: Assignable<RuntimeRouter, RecordsStarted> =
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

declare const floorRouter: FloorRouter;

declare const runtimeRouter: RuntimeRouter;

declare const scopedEffect: Effect.Effect<
  void,
  never,
  Scope.Scope | { readonly service: string }
>;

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

export const coreBefore: Effect.Effect<void, never, Scope.Scope> = onBefore(
  coreRouter,
  { to: 'a' },
  (t) => {
    const exact: CoreTransition = t;
    void exact;

    return Effect.succeed(redirect(coreTarget));
  },
);

// A criteria predicate reads the state's `data` with no cast to reach it.
export const coreBeforeByData: Effect.Effect<void, never, Scope.Scope> =
  onBefore(
    coreRouter,
    {
      to: (state) => {
        const data: unknown = state?.data;

        return Boolean(data);
      },
    },
    () => Effect.void,
  );

export const runtimeBeforeByData: Effect.Effect<void, never, Scope.Scope> =
  onBefore(
    runtimeRouter,
    { to: (state) => state?.data !== undefined },
    () => Effect.void,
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

declare const coreError6: CoreRejection;

export const coreCause: Cause.Cause<unknown> | undefined = causeOf(
  coreError6.detail,
);

export const transitionErrorEffectCause: Cause.Cause<unknown> | undefined =
  causeOf(transitionError.cause);

export const declaredLiteral: ResolveLiteral = effectResolve(
  'data',
  (t, injector) => {
    const structuralT: ResolveTransition = t;
    void structuralT;

    return Effect.succeed(injector.get<string>('other'));
  },
  { deps: ['other'], policy: { when: 'EAGER', async: 'NOWAIT' } },
);

export const coreDeclaredState: CoreStateDeclaration = {
  name: 'a',
  resolve: [
    declaredLiteral,
    effectResolve('core', (t: CoreTransition, injector) => {
      const exactI: CoreUIInjector = injector;
      void exactI;

      return Effect.succeed(t.params());
    }),
  ],
};

export const floorDeclaredState: FloorStateDeclaration = {
  name: 'a',
  resolve: [
    declaredLiteral,
    effectResolve('floor', (t: FloorTransition) => Effect.succeed(t.params())),
  ],
};

export const runtimeDeclaredState: RuntimeStateDeclaration = {
  name: 'a',
  resolve: [
    declaredLiteral,
    effectResolve('runtime', (t: RuntimeTransition, injector) => {
      const exactI: RuntimeUIInjector = injector;
      void exactI;

      return Effect.succeed(t.params());
    }),
  ],
};

export const coreDeclared: Effect.Effect<void, never, Scope.Scope> =
  declaredResolves(coreRouter);

export const floorDeclared: Effect.Effect<void, never, Scope.Scope> =
  declaredResolves(floorRouter);

export const runtimeDeclared: Effect.Effect<
  void,
  never,
  Scope.Scope | { readonly service: string }
> = declaredResolves<{ readonly service: string }>(runtimeRouter);

export const cleared: readonly Effect.Effect<void>[] = [
  clearError(coreRouter),
  clearError(floorRouter),
  clearError(runtimeRouter),
];

// @ts-expect-error -- it takes the router, not its ref
clearError(errorRef(coreRouter));
