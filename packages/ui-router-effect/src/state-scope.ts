import { Deferred, Effect, Exit, Scope } from 'effect';
import { UIRouter } from '@uirouter/core';

/** Options for {@link stateScope}. */
export interface StateScopeOptions<R = never> {
  /**
   * Runner used to fork the state's effect and cleanup fibers — pass
   * `runtime.runFork` from a `ManagedRuntime` so the effect can use its
   * services. Defaults to `Effect.runFork`.
   */
  readonly runFork?: (effect: Effect.Effect<unknown, unknown, R>) => void;
}

const makeScope = () => Effect.runSync(Scope.make());

type CloseableScope = ReturnType<typeof makeScope>;

interface Activation {
  readonly scope: CloseableScope;
  readonly exitSignal: Deferred.Deferred<void>;
  readonly fiberDone: Deferred.Deferred<void>;
  readonly closed: Deferred.Deferred<void>;
  cancelled: boolean;
}

function isActive(router: UIRouter, state: string): boolean {
  return router.globals.$current.path.some((node) => node.name === state);
}

/**
 * Bind an Effect `Scope` to a state's active lifetime.
 *
 * While `state` (an exact state name, not a glob) is in the router's settled
 * current path — including while any descendant is current — one `Scope` is
 * open and `effect` runs with that `Scope` provided so resources acquired with
 * `Effect.acquireRelease`, `Effect.addFinalizer` or `Effect.forkScoped` live
 * until the state exits. If `state` is already active at registration, the
 * scope opens immediately.
 *
 * Lifetimes follow settled transitions (`onSuccess`) only: an aborted,
 * superseded, redirected-away, ignored or failed transition opens and closes
 * nothing, and a parent's scope stays open across transitions between its
 * children. When a transition exits `state`, the running fiber is interrupted
 * and the scope closes with `Exit.void` (normal exit). Closing is not awaited
 * by the router's `onSuccess` hook, but close and open are sequenced per
 * registration: on a parameter change that re-enters `state`, the previous
 * fiber stops and its finalizers finish before the next scope runs `effect`.
 *
 * A failure or defect in `effect` never throws out of `onSuccess` or breaks
 * the router; it exits the fiber forked through the runner (with the default
 * `Effect.runFork`, as an unhandled fiber failure), and any finalizers
 * registered before the failure still run when the state exits.
 *
 * Returns a deregister function that removes the `onSuccess` hook and closes
 * the open scope, if any. Calling it more than once is harmless.
 *
 * @example
 * ```ts
 * import { Effect } from 'effect';
 * import type { UIRouter } from '@uirouter/core';
 * import { stateScope } from 'ui-router-effect';
 *
 * declare const router: UIRouter;
 *
 * const stop = stateScope(
 *   router,
 *   'inbox',
 *   Effect.gen(function* () {
 *     yield* Effect.addFinalizer(() => Effect.log('leaving inbox'));
 *     yield* Effect.log('entered inbox');
 *   }),
 * );
 *
 * stop();
 * ```
 */
export function stateScope(
  router: UIRouter,
  state: string,
  effect: Effect.Effect<unknown, unknown, Scope.Scope>,
  options?: StateScopeOptions,
): () => void;
/**
 * Bind an Effect `Scope` to a state's active lifetime, running the effect on a
 * custom runner (such as `ManagedRuntime.runFork`) that supplies services `R`.
 */
export function stateScope<R>(
  router: UIRouter,
  state: string,
  effect: Effect.Effect<unknown, unknown, R>,
  options: Required<StateScopeOptions<Exclude<R, Scope.Scope>>>,
): () => void;
export function stateScope<R = never>(
  router: UIRouter,
  state: string,
  effect: Effect.Effect<unknown, unknown, R>,
  options?: StateScopeOptions,
): () => void {
  // SAFETY: the public overloads guarantee `R` needs only `Scope` when `runFork` is omitted.
  const runFork = (options?.runFork ?? Effect.runFork) as (
    eff: Effect.Effect<unknown, unknown, Exclude<R, Scope.Scope>>,
  ) => void;

  let current: Activation | undefined;
  let lastClosed: Deferred.Deferred<void> | undefined;

  const open = (): void => {
    const prevClosed = lastClosed;
    lastClosed = undefined;

    const entry: Activation = {
      scope: makeScope(),
      exitSignal: Effect.runSync(Deferred.make<void>()),
      fiberDone: Effect.runSync(Deferred.make<void>()),
      closed: Effect.runSync(Deferred.make<void>()),
      cancelled: false,
    };

    current = entry;

    const runBody = Effect.suspend(() =>
      entry.cancelled
        ? Effect.void
        : Effect.raceFirst(
            Effect.provideService(effect, Scope.Scope, entry.scope),
            Deferred.await(entry.exitSignal),
          ),
    );

    const openEffect = (
      prevClosed
        ? Effect.flatMap(Deferred.await(prevClosed), () => runBody)
        : runBody
    ).pipe(Effect.ensuring(Deferred.succeed(entry.fiberDone, undefined)));

    runFork(openEffect);
  };

  const close = (): void => {
    const entry = current;

    if (!entry) return;
    current = undefined;
    entry.cancelled = true;
    lastClosed = entry.closed;

    const closeEffect = Effect.gen(function* () {
      yield* Deferred.succeed(entry.exitSignal, undefined);
      yield* Deferred.await(entry.fiberDone);
      yield* Scope.close(entry.scope, Exit.void);
    }).pipe(Effect.ensuring(Deferred.succeed(entry.closed, undefined)));

    runFork(closeEffect);
  };

  // SAFETY: `onSuccess` returns its deregistration function, typed only as `Function`.
  const deregisterHook = router.transitionService.onSuccess(
    {},
    (transition) => {
      if (transition.exiting().some((node) => node.name === state)) close();

      if (transition.entering().some((node) => node.name === state)) open();
    },
  ) as () => void;

  if (isActive(router, state)) {
    open();
  }

  let disposed = false;

  return () => {
    if (disposed) return;
    disposed = true;
    deregisterHook();
    close();
  };
}
