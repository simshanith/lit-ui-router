import { Deferred, Effect, Exit, FiberSet, Scope } from 'effect';

import type {
  RouterDeregisterFn,
  RouterStateDeclaration,
  RouterStateOrName,
} from '@repo/router-types';

/** The router surface {@link stateScope} reads; both cores' `UIRouter` satisfies it. */
export interface StateScopeRouter {
  /** Registers an object whose `dispose` runs when the router is disposed. */
  disposable(disposable: { dispose(): void }): void;
  /** The router's state registry, to look up an exact state declaration by name. */
  readonly stateRegistry: {
    /** Returns the registered state declaration for an exact state name, or `null` if unregistered. */
    get(stateOrName: string): RouterStateDeclaration | null | undefined;
  };
  /** The router's state service, to check whether a state is active. */
  readonly stateService: {
    /** Returns whether `stateOrName` is the current state or an ancestor of it. */
    includes(stateOrName: RouterStateOrName): boolean | undefined;
  };
  /** The router's transition service, to hook each successful transition. */
  readonly transitionService: {
    /** Registers a hook that runs after each transition succeeds. */
    onSuccess(
      criteria: Record<string, never>,
      callback: (transition: {
        treeChanges(): {
          readonly exiting: readonly {
            readonly state: { readonly name: string };
          }[];
          readonly entering: readonly {
            readonly state: { readonly name: string };
          }[];
        };
      }) => void,
    ): RouterDeregisterFn;
  };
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

const deferTurn: Effect.Effect<void> = Effect.promise(() => Promise.resolve());

const routerDisposers = new WeakMap<StateScopeRouter, Set<() => void>>();

function onRouterDispose(
  router: StateScopeRouter,
  cleanup: () => void,
): () => void {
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

function isActive(router: StateScopeRouter, state: string): boolean {
  const decl = router.stateRegistry.get(state);

  return !!decl && Boolean(router.stateService.includes(decl));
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
 * stays open.
 *
 * When a transition exits `state`, the running fiber is interrupted and the
 * scope closes with `Exit.void` (normal exit). Closing is not awaited by the
 * router's `onSuccess` hook, but close and open are sequenced per
 * registration: on a parameter change that re-enters `state`, the previous
 * fiber stops and its finalizers finish before the next scope runs `effect`.
 * A change to a `dynamic` parameter alone re-enters nothing, so the scope
 * stays open. When one transition exits a parent and its child, their scopes
 * start closing in the order the two were registered, not deepest first as
 * the router exits states, and neither close waits for the other, so async
 * finalizers can overlap.
 *
 * When one transition enters a parent and its child, their scopes also open in
 * registration order, and neither body waits for the other. Register the
 * parent's `stateScope` before its child's, or the child's body can run before
 * the parent's has set anything up. The router itself enters parent first and
 * waits for a parent's async `onEnter`; `stateScope` does not. On re-entry each
 * scope waits only for its own previous close, so a child can still reopen
 * before a parent whose finalizers are slow. Root-down opening is tracked in
 * {@link https://github.com/simshanith/lit-ui-router/issues/3016 | #3016}.
 *
 * A finalizer that never finishes blocks re-entry for that registration, and
 * the close of the caller's `Scope`. Router dispose starts closing the scope,
 * although the router runs no exit hooks on dispose;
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
 * interruption is not logged. The router's `defaultErrorHandler` never sees
 * these failures, though it does get what an `onSuccess` hook throws.
 *
 * @example
 * ```ts
 * import { Effect, Layer, ManagedRuntime } from 'effect';
 * import { stateScope, type StateScopeRouter } from 'ui-router-effect';
 *
 * declare const router: StateScopeRouter;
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
 *
 * @example
 * Register a parent's scope before its child's:
 * ```ts
 * import { Effect } from 'effect';
 * import { stateScope, type StateScopeRouter } from 'ui-router-effect';
 *
 * declare const router: StateScopeRouter;
 *
 * const scopes = Effect.gen(function* () {
 *   yield* stateScope(router, 'inbox', Effect.log('inbox opens first'));
 *   yield* stateScope(router, 'inbox.message', Effect.log('then its child'));
 * });
 * ```
 */
export function stateScope<A, E, R>(
  router: StateScopeRouter,
  state: string,
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<void, never, Scope.Scope | Exclude<R, Scope.Scope>> {
  return Effect.gen(function* () {
    const runFork = yield* FiberSet.makeRuntime<Exclude<R, Scope.Scope>>();

    let current: Activation | undefined;
    let lastClosed: Deferred.Deferred<void> | undefined;
    let detached = false;

    const open = (): void => {
      // A live activation is closed first, never overwritten: its scope would leak.
      close();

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

    // SAFETY: `onSuccess` returns its deregistration function, typed only as `Function` in core.
    const deregisterHook = router.transitionService.onSuccess(
      {},
      (transition) => {
        // Headless `ui-router-runtime` omits `entering()`/`exiting()` (they live in `./compat`); both cores expose `treeChanges()`.
        const changes = transition.treeChanges();

        if (changes.exiting.some((node) => node.state.name === state)) close();

        if (changes.entering.some((node) => node.state.name === state)) open();
      },
    ) as () => void;

    const unregisterDispose = onRouterDispose(router, () => {
      detached = true;
      deregisterHook();
      close();
    });

    // Added after FiberSet.makeRuntime so this finalizer runs first (LIFO), before FiberSet interrupts in-flight closes.
    yield* Effect.addFinalizer(() =>
      Effect.suspend(() => {
        detached = true;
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

    // An `onSuccess` hook above priority 10000 registers before the router updates its globals, and this hook misses that transition.
    const recheck = Effect.map(deferTurn, () => {
      if (detached) return;

      if (!isActive(router, state)) close();
      else if (!current) open();
    });

    // Forked before `open()`, so a scope opened on stale globals is cancelled before its body starts.
    runFork(recheck);

    if (isActive(router, state)) open();
  });
}
