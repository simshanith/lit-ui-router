import { Deferred, Effect, Exit, FiberSet, Scope } from 'effect';
import { UIRouter } from '@uirouter/core';

const makeScope = () => Effect.runSync(Scope.make());

type CloseableScope = ReturnType<typeof makeScope>;

interface Activation {
  readonly scope: CloseableScope;
  readonly exitSignal: Deferred.Deferred<void>;
  readonly fiberDone: Deferred.Deferred<void>;
  readonly closed: Deferred.Deferred<void>;
  cancelled: boolean;
}

const deferTurn: Effect.Effect<void> = Effect.promise(() => Promise.resolve());

const routerDisposers = new WeakMap<UIRouter, Set<() => void>>();

function onRouterDispose(router: UIRouter, cleanup: () => void): () => void {
  let set = routerDisposers.get(router);

  if (!set) {
    const callbacks = new Set<() => void>();
    set = callbacks;
    routerDisposers.set(router, callbacks);
    router.disposable({
      dispose() {
        routerDisposers.delete(router);

        for (const fn of [...callbacks]) {
          fn();
        }

        callbacks.clear();
      },
    });
  }

  set.add(cleanup);

  return () => {
    set.delete(cleanup);
  };
}

function isActive(router: UIRouter, state: string): boolean {
  const decl = router.stateRegistry.get(state);

  return !!decl && router.stateService.includes(decl);
}

function logIfFailure<A, E, R>(
  state: string,
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<void, never, R> {
  return Effect.flatMap(Effect.exit(effect), (exit) =>
    Exit.isFailure(exit)
      ? Effect.logError(`stateScope(${state})`, exit.cause)
      : Effect.void,
  );
}

function closeActivation(
  state: string,
  entry: Activation,
): Effect.Effect<void> {
  return Effect.gen(function* () {
    yield* Deferred.succeed(entry.exitSignal, undefined);
    yield* Deferred.await(entry.fiberDone);
    yield* logIfFailure(state, Scope.close(entry.scope, Exit.void));
  }).pipe(Effect.ensuring(Deferred.succeed(entry.closed, undefined)));
}

/**
 * Bind an Effect `Scope` to a state's active lifetime.
 *
 * Returns a scoped `Effect` whose registration lives in the caller's `Scope`
 * (for example via `Layer.effectDiscard` on Effect 4, `Layer.scopedDiscard` on
 * Effect 3, or `Effect.scoped`) and captures the caller's context, so
 * application services and the configured logger reach `effect` directly. When
 * the caller's `Scope` closes, the `onSuccess` hook is removed, the running
 * body fiber is interrupted, and the open state scope's finalizers finish
 * before the caller's `Scope` finishes closing.
 *
 * While `state` (an exact state name, not a glob) is in the router's settled
 * current path — including while any descendant is current — one `Scope` is
 * open and `effect` runs with that `Scope` provided so resources acquired with
 * `Effect.acquireRelease`, `Effect.addFinalizer` or `Effect.forkScoped` live
 * until the state exits. If `state` is already active at registration, the
 * scope opens immediately. `effect` starts after the synchronous `onSuccess`
 * hook turn completes, so later-registered `onSuccess` hooks (such as
 * `routeRef`) have settled first.
 *
 * Lifetimes follow settled transitions (`onSuccess`) only: an aborted,
 * superseded, redirected-away, ignored or failed transition opens and closes
 * nothing, and a parent's scope stays open across transitions between its
 * children. `reload: true` closes and reopens; a parent above the reload state
 * stays open. Registering from inside an `onSuccess` hook with priority above
 * 10000 during the transition that enters the state does not open for that
 * transition.
 *
 * When a transition exits `state`, the running fiber is interrupted and the
 * scope closes with `Exit.void` (normal exit). Closing is not awaited by the
 * router's `onSuccess` hook, but close and open are sequenced per
 * registration: on a parameter change that re-enters `state`, the previous
 * fiber stops and its finalizers finish before the next scope runs `effect`.
 * A finalizer that never finishes blocks re-entry for that registration, and
 * the close of the caller's `Scope`. Router dispose starts closing the scope;
 * closing the caller's `Scope` afterwards waits for it. `effect` has no fixed
 * start order relative to the transition's promise.
 *
 * Close the caller's `Scope` from a detached fiber, never from inside `effect`
 * or one of its finalizers: that close waits on the fiber making it and never
 * finishes.
 *
 * A failure or defect in `effect` — or a finalizer that dies during close —
 * never throws out of `onSuccess` or breaks the router; it is logged with
 * `Effect.logError` through the caller's logger, and any finalizers registered
 * before a body failure still run when the state exits. Pure exit-driven
 * interruption is not logged.
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import type { UIRouter } from '@uirouter/core';
 * import { stateScope } from 'ui-router-effect';
 *
 * declare const router: UIRouter;
 *
 * const inboxScope = Layer.effectDiscard(
 *   stateScope(
 *     router,
 *     'inbox',
 *     Effect.gen(function* () {
 *       yield* Effect.addFinalizer(() => Effect.log('leaving inbox'));
 *       yield* Effect.log('entered inbox');
 *     }),
 *   ),
 * );
 *
 * const runtime = ManagedRuntime.make(inboxScope);
 * await runtime.dispose();
 * ```
 */
export function stateScope<A, E, R>(
  router: UIRouter,
  state: string,
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<void, never, Scope.Scope | Exclude<R, Scope.Scope>> {
  return Effect.gen(function* () {
    const runFork = yield* FiberSet.makeRuntime<Exclude<R, Scope.Scope>>();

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
              logIfFailure(
                state,
                Effect.provideService(effect, Scope.Scope, entry.scope),
              ),
              Deferred.await(entry.exitSignal),
            ),
      );

      // Defer past the synchronous onSuccess turn so later hooks (like routeRef) settle first on both majors.
      const waitReady = prevClosed
        ? Effect.flatMap(deferTurn, () => Deferred.await(prevClosed))
        : deferTurn;

      const openEffect = Effect.flatMap(waitReady, () => runBody).pipe(
        Effect.ensuring(Deferred.succeed(entry.fiberDone, undefined)),
      );

      runFork(openEffect);
    };

    const close = (): void => {
      const entry = current;

      if (!entry) return;
      current = undefined;
      entry.cancelled = true;
      lastClosed = entry.closed;

      runFork(closeActivation(state, entry));
    };

    // SAFETY: `onSuccess` returns its deregistration function, typed only as `Function`.
    const deregisterHook = router.transitionService.onSuccess(
      {},
      (transition) => {
        if (transition.exiting().some((node) => node.name === state)) close();

        if (transition.entering().some((node) => node.name === state)) open();
      },
    ) as () => void;

    const unregisterDispose = onRouterDispose(router, () => {
      deregisterHook();
      close();
    });

    // Added after FiberSet.makeRuntime so this finalizer runs first (LIFO), before FiberSet interrupts in-flight closes.
    yield* Effect.addFinalizer(() =>
      Effect.suspend(() => {
        unregisterDispose();
        deregisterHook();

        const entry = current;

        if (entry) {
          current = undefined;
          entry.cancelled = true;
          lastClosed = entry.closed;

          return closeActivation(state, entry);
        }

        return lastClosed ? Deferred.await(lastClosed) : Effect.void;
      }),
    );

    if (isActive(router, state)) {
      open();
    }
  });
}
