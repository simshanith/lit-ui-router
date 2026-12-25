import { Data, Effect } from 'effect';
import type { Scope } from 'effect';

import type {
  RouterParams,
  RouterStateDeclaration,
  RouterStateOrName,
  RouterTransition,
} from '@repo/router-types';

import type {
  HookCriteria,
  HookRegistrationOptions,
  HookRouter,
  HookTargetState,
  HookTransition,
  HookTransitionOf,
  HookTransitionOptions,
} from './hook-types.js';
import { registerScoped, registerSettledHook } from './transition-runner.js';

type RawHookResult = boolean | void | Promise<boolean | void>;

/**
 * Control-flow outcome telling UI-Router to abort the transition
 * (`RejectType.ABORTED`, equivalent to returning `false` from a core hook).
 *
 * `TransitionAbort` is a hook return value that instructs UI-Router to abort a
 * transition, whereas `TransitionAborted` is the error a settled navigation
 * fails with.
 *
 * Construct with {@link abort}.
 */
export interface TransitionAbort {
  /** Discriminant tag for pattern matching (`Match.tag`). */
  readonly _tag: 'TransitionAbort';
}

/**
 * Control-flow outcome telling UI-Router to redirect the transition to
 * {@link target} (`RejectType.SUPERSEDED` with `redirected: true`, chained
 * onto the navigation promise).
 *
 * `TransitionRedirect` is a hook return value that instructs UI-Router to
 * redirect a transition, whereas `TransitionSuperseded` is the error a
 * superseded navigation fails with.
 *
 * Construct with {@link redirect}.
 */
export interface TransitionRedirect {
  /** Discriminant tag for pattern matching (`Match.tag`). */
  readonly _tag: 'TransitionRedirect';
  /** A pre-built `TargetState`, or a state name / declaration to target. */
  readonly target: HookTargetState | RouterStateOrName;
  /** Parameters forwarded to `stateService.target` when `target` is a state name or declaration. */
  readonly params?: RouterParams | undefined;
  /** Options forwarded to `stateService.target` when `target` is a state name or declaration. */
  readonly options?: HookTransitionOptions | undefined;
}

/**
 * The success-channel return type of a lifecycle transition hook Effect
 * (`onBefore`, `onStart`, `onExit`, `onRetain`, `onEnter`, `onFinish`).
 *
 * Return `void` (`undefined`) to let the transition proceed, {@link abort} to
 * cancel it as `RejectType.ABORTED`, or {@link redirect} to redirect it.
 * Expected control flow lives in the success channel so domain failures in `E`
 * and defects remain distinct (`RejectType.ERROR`) and `Effect.withSpan` does
 * not mark normal redirects or aborts as errored spans.
 */
export type HookOutcome = void | TransitionAbort | TransitionRedirect;

/**
 * Callback for transition-level lifecycle hooks (`onBefore`, `onStart`,
 * `onFinish`).
 */
export type TransitionEffectHook<
  E,
  R,
  TTransition extends RouterTransition = HookTransition,
> = (transition: TTransition) => Effect.Effect<HookOutcome, E, R>;

/**
 * Callback for state-level lifecycle hooks (`onExit`, `onRetain`, `onEnter`).
 */
export type StateEffectHook<
  E,
  R,
  TTransition extends RouterTransition = HookTransition,
> = (
  transition: TTransition,
  state: RouterStateDeclaration,
) => Effect.Effect<HookOutcome, E, R>;

/**
 * Callback for post-settle hooks (`onSuccess`, `onError`). Post-settle hooks
 * cannot abort or redirect a transition, so {@link TransitionAbort} and
 * {@link TransitionRedirect} outcomes are rejected at compile time.
 */
export type SettledEffectHook<
  A,
  E,
  R,
  TTransition extends RouterTransition = HookTransition,
> = (
  transition: TTransition,
) => Effect.Effect<Exclude<A, TransitionAbort | TransitionRedirect>, E, R>;

type HookControl = TransitionAbort | TransitionRedirect;

const HookControl = Data.taggedEnum<HookControl>();

function isTargetState(
  value: HookTargetState | RouterStateOrName,
): value is HookTargetState {
  return typeof value === 'object' && typeof value.name === 'function';
}

function toHookResult(
  transition: HookTransition,
  outcome: HookOutcome,
): void | boolean | HookTargetState {
  if (outcome === undefined) return undefined;

  return HookControl.$match(outcome, {
    TransitionAbort: () => false,
    TransitionRedirect: ({ target, params, options }) =>
      isTargetState(target)
        ? target
        : transition.router.stateService.target(target, params, options),
  });
}

function registerTransitionLifecycleHook<TRouter extends HookRouter, E, R>(
  router: TRouter,
  kind: 'onBefore' | 'onStart' | 'onFinish',
  criteria: HookCriteria<HookTransitionOf<TRouter>>,
  callback: TransitionEffectHook<E, R, HookTransitionOf<TRouter>>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  // SAFETY: the router delivers its own concrete transition instances to criteria and callbacks.
  const structuralCriteria = criteria as HookCriteria;
  // SAFETY: same router-delivered concrete transition guarantee as above.
  const runCallback = callback as TransitionEffectHook<E, R>;

  return registerScoped<R>(router, 'Hook scope closed', (runner) => {
    // SAFETY: both cores' hook registrations return their deregister fn (typed `Function` in core).
    return router.transitionService[kind](
      structuralCriteria,
      (transition: HookTransition): RawHookResult =>
        // SAFETY: `toHookResult` returns `void`, `false`, or a `TargetState` created by `router.stateService.target`.
        runner.run(
          transition,
          'hook',
          Effect.suspend(() => runCallback(transition)),
          (outcome) => toHookResult(transition, outcome),
        ) as RawHookResult,
      options,
    ) as () => void;
  });
}

function registerStateLifecycleHook<TRouter extends HookRouter, E, R>(
  router: TRouter,
  kind: 'onExit' | 'onRetain' | 'onEnter',
  criteria: HookCriteria<HookTransitionOf<TRouter>>,
  callback: StateEffectHook<E, R, HookTransitionOf<TRouter>>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  // SAFETY: the router delivers its own concrete transition instances to criteria and callbacks.
  const structuralCriteria = criteria as HookCriteria;
  // SAFETY: same router-delivered concrete transition guarantee as above.
  const runCallback = callback as StateEffectHook<E, R>;

  return registerScoped<R>(router, 'Hook scope closed', (runner) => {
    // SAFETY: both cores' hook registrations return their deregister fn (typed `Function` in core).
    return router.transitionService[kind](
      structuralCriteria,
      (
        transition: HookTransition,
        state: RouterStateDeclaration,
      ): RawHookResult =>
        // SAFETY: `toHookResult` returns `void`, `false`, or a `TargetState` created by `router.stateService.target`.
        runner.run(
          transition,
          'hook',
          Effect.suspend(() => runCallback(transition, state)),
          (outcome) => toHookResult(transition, outcome),
        ) as RawHookResult,
      options,
    ) as () => void;
  });
}

/**
 * Create a {@link TransitionAbort} hook outcome that aborts the transition
 * (`RejectType.ABORTED`).
 *
 * @example
 * ```ts
 * import { Effect } from 'effect';
 * import { abort, onBefore, type HookRouter } from 'ui-router-effect';
 *
 * declare const router: HookRouter;
 * declare const canLeave: () => Effect.Effect<boolean>;
 *
 * const guard = onBefore(router, { from: 'editor' }, () =>
 *   Effect.gen(function* () {
 *     if (!(yield* canLeave())) return abort();
 *   }),
 * );
 * ```
 */
export function abort(): TransitionAbort {
  return HookControl.TransitionAbort();
}

/**
 * Create a {@link TransitionRedirect} hook outcome that redirects the
 * transition to a pre-built `TargetState`.
 *
 * @example
 * ```ts
 * import { Effect } from 'effect';
 * import { onBefore, redirect, type HookRouter } from 'ui-router-effect';
 *
 * declare const router: HookRouter;
 * declare const isSignedIn: () => Effect.Effect<boolean>;
 *
 * const authGuard = onBefore(router, { to: 'admin.**' }, () =>
 *   Effect.gen(function* () {
 *     if (!(yield* isSignedIn())) return redirect('login');
 *   }),
 * );
 * ```
 */
export function redirect(target: HookTargetState): TransitionRedirect;
/**
 * Create a {@link TransitionRedirect} hook outcome that redirects the
 * transition to `to` with optional `params` and `options`, resolved through
 * `transition.router.stateService.target(to, params, options)`.
 */
export function redirect(
  to: RouterStateOrName,
  params?: RouterParams,
  options?: HookTransitionOptions,
): TransitionRedirect;
export function redirect(
  target: HookTargetState | RouterStateOrName,
  params?: RouterParams,
  options?: HookTransitionOptions,
): TransitionRedirect {
  return HookControl.TransitionRedirect({ target, params, options });
}

/**
 * Register a scoped `onBefore` transition hook whose callback returns an
 * Effect. Works on both `@uirouter/core` and `ui-router-runtime`.
 *
 * Registration lives in the caller's `Scope` and captures the caller's context
 * (services, logger, tracer) without any registration-time parent span.
 * Closing the caller's `Scope` deregisters the hook, aborts any affected
 * transition promptly, and awaits interruption (including finalizers) of its
 * in-flight fibers. If a newer transition starts, `transition.abort()` is
 * called, or `router.dispose()` runs while the hook is in flight, interruption
 * starts and the transition settles promptly. Cancelling an in-flight
 * `onBefore` hook when a newer transition starts rejects the older transition
 * with `RejectType.ABORTED` rather than `RejectType.SUPERSEDED` — on
 * `@uirouter/core` and `ui-router-runtime` a non-redirect `SUPERSEDED` reaches
 * `defaultErrorHandler` and is logged while `ABORTED` is not, so the older
 * navigation fails silently, and callers mapping rejection types see an aborted
 * error rather than superseded — whereas `RUN`-phase hooks reject with
 * `RejectType.SUPERSEDED`. The newer navigation wins over an unstarted older
 * transition only while that older transition's Effect hook or resolve is in
 * flight; if the older transition is paused in a non-Effect `onBefore` hook,
 * before or after its Effect hooks, when the newer transition starts, it is
 * not tracked and can still finish and win. An older navigation to the same
 * target as the one that started is not aborted: it is settled at once with
 * `RejectType.IGNORED`, and a {@link go} that started it follows the newer one.
 * Hook finalizers run in the background and may still be finishing when the
 * next transition proceeds.
 *
 * Starting another navigation from inside the hook cancels the hook, as any
 * newer navigation does: a {@link go} run inside it is interrupted and aborts
 * the navigation it started. Return {@link redirect} to send the transition
 * elsewhere.
 *
 * Return `void` to proceed, {@link abort} to abort (`RejectType.ABORTED`), or
 * {@link redirect} to redirect. A failure in `E` rejects the transition with
 * `RejectType.ERROR` whose `detail` is the value the Effect failed with; a
 * defect or a synchronous throw does the same with the value it died with
 * (`Cause.squash`). {@link causeOf} reads the Effect `Cause` back from that
 * value. A failure that is itself a router `Rejection` is wrapped in an
 * `Error` whose `cause` is that rejection, so a hook can't pass one off as the
 * router's own abort, supersede or invalid target; use {@link abort} and
 * {@link redirect} for those. Under {@link go} a failed hook is a
 * `TransitionError` whose `cause` is the value.
 *
 * Adds no spans of its own and strips any registration-time parent span, so
 * `Effect.withSpan` inside the hook starts with no inherited registration span.
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import { onBefore, redirect, type HookRouter } from 'ui-router-effect';
 *
 * declare const router: HookRouter;
 * declare const checkSession: Effect.Effect<boolean>;
 *
 * const guardLayer = Layer.effectDiscard(
 *   onBefore(router, { to: 'admin.**' }, () =>
 *     Effect.gen(function* () {
 *       const ok = yield* checkSession;
 *       if (!ok) return redirect('login');
 *     }),
 *   ),
 * );
 *
 * // ManagedRuntime builds layers lazily; run once to attach the hook.
 * const runtime = ManagedRuntime.make(guardLayer);
 * void runtime.runPromise(Effect.void);
 * ```
 */
export function onBefore<TRouter extends HookRouter, E, R>(
  router: TRouter,
  criteria: HookCriteria<HookTransitionOf<TRouter>>,
  callback: TransitionEffectHook<E, R, HookTransitionOf<TRouter>>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  return registerTransitionLifecycleHook(
    router,
    'onBefore',
    criteria,
    callback,
    options,
  );
}

/**
 * Register a scoped `onStart` transition hook whose callback returns an
 * Effect. Works on both `@uirouter/core` and `ui-router-runtime`.
 *
 * Runs as a matching transition starts, with the same scoped deregistration,
 * prompt interruption and settlement, {@link HookOutcome} control flow, and
 * failure handling as {@link onBefore}. Superseded in-flight
 * `onStart` hooks reject with `RejectType.SUPERSEDED`.
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import { onStart, type HookRouter } from 'ui-router-effect';
 *
 * declare const router: HookRouter;
 *
 * const hookLayer = Layer.effectDiscard(
 *   onStart(router, { to: 'inbox.**' }, (transition) =>
 *     Effect.log(`starting ${transition.to().name}`),
 *   ),
 * );
 *
 * const runtime = ManagedRuntime.make(hookLayer);
 * void runtime.runPromise(Effect.void);
 * ```
 */
export function onStart<TRouter extends HookRouter, E, R>(
  router: TRouter,
  criteria: HookCriteria<HookTransitionOf<TRouter>>,
  callback: TransitionEffectHook<E, R, HookTransitionOf<TRouter>>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  return registerTransitionLifecycleHook(
    router,
    'onStart',
    criteria,
    callback,
    options,
  );
}

/**
 * Register a scoped `onExit` state hook whose callback returns an Effect.
 * Works on both `@uirouter/core` and `ui-router-runtime`.
 *
 * Runs for each matching state being exited during a transition, receiving
 * `(transition, state)`. Supports {@link abort}, {@link redirect}, scoped
 * deregistration, and prompt interruption and settlement on supersede
 * (`RejectType.SUPERSEDED`), abort, dispose, or scope close (see
 * {@link onBefore}).
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import { abort, onExit, type HookRouter } from 'ui-router-effect';
 *
 * declare const router: HookRouter;
 * declare const hasUnsavedChanges: Effect.Effect<boolean>;
 *
 * const hookLayer = Layer.effectDiscard(
 *   onExit(router, { exiting: 'editor' }, () =>
 *     Effect.gen(function* () {
 *       if (yield* hasUnsavedChanges) return abort();
 *     }),
 *   ),
 * );
 *
 * const runtime = ManagedRuntime.make(hookLayer);
 * void runtime.runPromise(Effect.void);
 * ```
 */
export function onExit<TRouter extends HookRouter, E, R>(
  router: TRouter,
  criteria: HookCriteria<HookTransitionOf<TRouter>>,
  callback: StateEffectHook<E, R, HookTransitionOf<TRouter>>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  return registerStateLifecycleHook(
    router,
    'onExit',
    criteria,
    callback,
    options,
  );
}

/**
 * Register a scoped `onRetain` state hook whose callback returns an Effect.
 * Works on both `@uirouter/core` and `ui-router-runtime`.
 *
 * Runs for each matching state retained across a transition, receiving
 * `(transition, state)`. Supports {@link abort}, {@link redirect}, scoped
 * deregistration, and prompt interruption and settlement on supersede
 * (`RejectType.SUPERSEDED`), abort, dispose, or scope close (see
 * {@link onBefore}).
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import { onRetain, type HookRouter } from 'ui-router-effect';
 *
 * declare const router: HookRouter;
 *
 * const hookLayer = Layer.effectDiscard(
 *   onRetain(router, { retained: 'inbox' }, (_transition, state) =>
 *     Effect.log(`retained ${state.name}`),
 *   ),
 * );
 *
 * const runtime = ManagedRuntime.make(hookLayer);
 * void runtime.runPromise(Effect.void);
 * ```
 */
export function onRetain<TRouter extends HookRouter, E, R>(
  router: TRouter,
  criteria: HookCriteria<HookTransitionOf<TRouter>>,
  callback: StateEffectHook<E, R, HookTransitionOf<TRouter>>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  return registerStateLifecycleHook(
    router,
    'onRetain',
    criteria,
    callback,
    options,
  );
}

/**
 * Register a scoped `onEnter` state hook whose callback returns an Effect.
 * Works on both `@uirouter/core` and `ui-router-runtime`.
 *
 * Runs for each matching state being entered during a transition, receiving
 * `(transition, state)`. Supports {@link abort}, {@link redirect}, scoped
 * deregistration, and prompt interruption and settlement on supersede
 * (`RejectType.SUPERSEDED`), abort, dispose, or scope close (see
 * {@link onBefore}).
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import { onEnter, type HookRouter } from 'ui-router-effect';
 *
 * declare const router: HookRouter;
 *
 * const hookLayer = Layer.effectDiscard(
 *   onEnter(router, { entering: 'inbox.**' }, (transition, state) =>
 *     Effect.log(`entering ${state.name} (${transition.$id})`),
 *   ),
 * );
 *
 * const runtime = ManagedRuntime.make(hookLayer);
 * void runtime.runPromise(Effect.void);
 * ```
 */
export function onEnter<TRouter extends HookRouter, E, R>(
  router: TRouter,
  criteria: HookCriteria<HookTransitionOf<TRouter>>,
  callback: StateEffectHook<E, R, HookTransitionOf<TRouter>>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  return registerStateLifecycleHook(
    router,
    'onEnter',
    criteria,
    callback,
    options,
  );
}

/**
 * Register a scoped `onFinish` transition hook whose callback returns an
 * Effect. Works on both `@uirouter/core` and `ui-router-runtime`.
 *
 * Runs just before a matching transition completes, after entering states and
 * resolves have settled. Supports {@link abort}, {@link redirect}, scoped
 * deregistration, and prompt interruption and settlement on supersede
 * (`RejectType.SUPERSEDED`), abort, dispose, or scope close (see
 * {@link onBefore}).
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import { onFinish, type HookRouter } from 'ui-router-effect';
 *
 * declare const router: HookRouter;
 *
 * const hookLayer = Layer.effectDiscard(
 *   onFinish(router, { to: 'checkout' }, (transition) =>
 *     Effect.log(`finishing ${transition.to().name}`),
 *   ),
 * );
 *
 * const runtime = ManagedRuntime.make(hookLayer);
 * void runtime.runPromise(Effect.void);
 * ```
 */
export function onFinish<TRouter extends HookRouter, E, R>(
  router: TRouter,
  criteria: HookCriteria<HookTransitionOf<TRouter>>,
  callback: TransitionEffectHook<E, R, HookTransitionOf<TRouter>>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  return registerTransitionLifecycleHook(
    router,
    'onFinish',
    criteria,
    callback,
    options,
  );
}

/**
 * Register a scoped `onSuccess` post-settle hook whose callback returns an
 * Effect. Works on both `@uirouter/core` and `ui-router-runtime`.
 *
 * Runs after a matching transition succeeds. Because the transition has
 * already settled, `onSuccess` cannot abort or redirect (`TransitionAbort` and
 * `TransitionRedirect` return values are rejected at compile time) and is not
 * interrupted by later transitions. Failures and defects are logged with
 * `Effect.logError` through the caller's logger rather than throwing into the
 * router; closing the caller's `Scope` or calling `router.dispose()`
 * deregisters the hook and interrupts any still-running fibers. Strips any
 * registration-time parent span.
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import { onSuccess, type HookRouter } from 'ui-router-effect';
 *
 * declare const router: HookRouter;
 *
 * const hookLayer = Layer.effectDiscard(
 *   onSuccess(router, {}, (transition) =>
 *     Effect.log(`navigated to ${transition.to().name}`),
 *   ),
 * );
 *
 * const runtime = ManagedRuntime.make(hookLayer);
 * void runtime.runPromise(Effect.void);
 * ```
 */
export function onSuccess<TRouter extends HookRouter, A, E, R>(
  router: TRouter,
  criteria: HookCriteria<HookTransitionOf<TRouter>>,
  callback: SettledEffectHook<A, E, R, HookTransitionOf<TRouter>>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  // SAFETY: the router delivers its own concrete transition instances to criteria and callbacks.
  const structuralCriteria = criteria as HookCriteria;

  // SAFETY: same router-delivered concrete transition guarantee as above.
  const runCallback = callback as (
    transition: HookTransition,
  ) => Effect.Effect<unknown, E, R>;

  return registerSettledHook(
    router,
    'onSuccess',
    structuralCriteria,
    runCallback,
    options,
  );
}

/**
 * Register a scoped `onError` post-settle hook whose callback returns an
 * Effect. Works on both `@uirouter/core` and `ui-router-runtime`.
 *
 * Runs after a matching transition rejects (`transition.error()` holds the
 * router's `Rejection`). Because the transition has already settled, `onError`
 * cannot abort or redirect (`TransitionAbort` and `TransitionRedirect` return
 * values are rejected at compile time) and is not interrupted by later
 * transitions. Failures and defects in the callback are logged with
 * `Effect.logError` through the caller's logger rather than throwing into the
 * router; closing the caller's `Scope` or calling `router.dispose()`
 * deregisters the hook and interrupts any still-running fibers. Strips any
 * registration-time parent span.
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import { onError, type HookRouter } from 'ui-router-effect';
 *
 * declare const router: HookRouter;
 *
 * const hookLayer = Layer.effectDiscard(
 *   onError(router, {}, (transition) =>
 *     Effect.logWarning(`transition failed: ${transition.error()?.message}`),
 *   ),
 * );
 *
 * const runtime = ManagedRuntime.make(hookLayer);
 * void runtime.runPromise(Effect.void);
 * ```
 */
export function onError<TRouter extends HookRouter, A, E, R>(
  router: TRouter,
  criteria: HookCriteria<HookTransitionOf<TRouter>>,
  callback: SettledEffectHook<A, E, R, HookTransitionOf<TRouter>>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  // SAFETY: the router delivers its own concrete transition instances to criteria and callbacks.
  const structuralCriteria = criteria as HookCriteria;

  // SAFETY: same router-delivered concrete transition guarantee as above.
  const runCallback = callback as (
    transition: HookTransition,
  ) => Effect.Effect<unknown, E, R>;

  return registerSettledHook(
    router,
    'onError',
    structuralCriteria,
    runCallback,
    options,
  );
}
