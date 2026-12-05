import {
  Context,
  Data,
  Effect,
  Exit,
  Fiber,
  FiberSet,
  Scope,
  Tracer,
} from 'effect';
import {
  HookMatchCriteria,
  HookRegOptions,
  Rejection,
  Resolvable,
  Transition,
  UIRouter,
} from '@uirouter/core';

type Deregister = () => void;

type CancelReason =
  | { readonly _tag: 'Aborted' }
  | { readonly _tag: 'Disposed' }
  | { readonly _tag: 'Superseded'; readonly by: Transition }
  | { readonly _tag: 'ScopeClosed'; readonly label: string }
  | { readonly _tag: 'StateExited'; readonly state: string }
  | { readonly _tag: 'Rejected'; readonly rejection: Rejection };

const CancelReason = Data.taggedEnum<CancelReason>();

interface RunningTask {
  readonly resolvable?: Resolvable;
  readonly cancel: (reason: CancelReason) => void;
  readonly fiber: () => Fiber.Fiber<unknown, unknown> | undefined;
}

interface TransitionEntry {
  readonly tasks: Set<RunningTask>;
  readonly resolvables: Map<Resolvable, RunningTask>;
  readonly restoreAbort: () => void;
  redirectedTo: Transition | undefined;
  promiseAttached: boolean;
  cleaned: boolean;
}

interface RouterTracker {
  readonly registrations: Set<() => void>;
  readonly transitions: Map<Transition, TransitionEntry>;
  readonly startedTransitions: WeakSet<Transition>;
  readonly committedResolvables: Map<Resolvable, RunningTask>;
  readonly deregisterStart: Deregister;
  readonly deregisterCreate: Deregister;
  readonly deregisterSuccess: Deregister;
  readonly unregisterDispose: Deregister;
}

interface TrackerHandle {
  readonly tracker: RouterTracker;
  readonly release: Deregister;
}

interface FiberSlot {
  current: Fiber.Fiber<unknown, unknown> | undefined;
}

interface DeregisterSlot {
  current: Deregister | undefined;
}

export interface ScopedRunner<R> {
  readonly run: <A, E, Out>(
    transition: Transition,
    effect: Effect.Effect<A, E, R>,
    mapSuccess: (value: A) => Out,
    resolvable?: Resolvable,
  ) => Out | Promise<Out>;
}

const TRACKER_PRIORITY = Number.MAX_SAFE_INTEGER;

const routerDisposers = new WeakMap<UIRouter, Set<() => void>>();

const routerTrackers = new WeakMap<UIRouter, RouterTracker>();

type ContextMapper = <A, E, R>(
  self: Effect.Effect<A, E, R>,
  f: (context: Context.Context<never>) => Context.Context<never>,
) => Effect.Effect<A, E, R>;

interface DualContextEffect {
  readonly updateContext?: ContextMapper;
  readonly mapInputContext?: ContextMapper;
}

function makeDetachedRuntime<R>(): Effect.Effect<
  <A, E>(effect: Effect.Effect<A, E, R>) => Fiber.Fiber<A, E>,
  never,
  Scope.Scope | R
> {
  // SAFETY: Effect 4 exposes `updateContext` and Effect 3 exposes `mapInputContext` with identical `(self, f)` signatures.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- each Effect major's types omit the other's context mapper until Effect 3 leaves the peer
  const dual = Effect as unknown as DualContextEffect;
  // Dynamic keys keep bundlers from emitting IMPORT_IS_UNDEFINED on the other Effect major.
  // SAFETY: keys are exact members of `DualContextEffect`.
  const v4Key = ['update', 'Context'].join('') as keyof DualContextEffect;
  // SAFETY: keys are exact members of `DualContextEffect`.
  const v3Key = ['mapInput', 'Context'].join('') as keyof DualContextEffect;
  const mapContext = (dual[v4Key] ?? dual[v3Key])!;

  return mapContext(FiberSet.makeRuntime<R>(), Context.omit(Tracer.ParentSpan));
}

function onRouterDispose(router: UIRouter, cleanup: () => void): Deregister {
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

function redirectChain(transition: Transition): Set<Transition> {
  const chain = new Set<Transition>();
  let current: Transition | null = transition;

  while (current && !chain.has(current)) {
    chain.add(current);
    current = current.redirectedFrom();
  }

  return chain;
}

// A redirect gets a fresh `$id`, so navigations are ordered by the `$id` each one began with.
function originId(transition: Transition): number {
  let origin = transition;

  for (
    let previous = origin.redirectedFrom();
    previous;
    previous = origin.redirectedFrom()
  ) {
    origin = previous;
  }

  return origin.$id;
}

function rejectionForCancel(reason: CancelReason, router: UIRouter): Rejection {
  return CancelReason.$match(reason, {
    Aborted: () => Rejection.aborted(),
    Disposed: () =>
      Rejection.aborted(
        `UIRouter instance #${router.$id} has been stopped (disposed)`,
      ),
    Superseded: ({ by }) => Rejection.superseded(by),
    ScopeClosed: ({ label }) => Rejection.aborted(label),
    StateExited: ({ state }) => Rejection.aborted(`State '${state}' exited`),
    Rejected: ({ rejection }) => rejection,
  });
}

function cleanupTransitionEntry(
  tracker: RouterTracker,
  transition: Transition,
  entry: TransitionEntry,
): void {
  if (entry.cleaned || entry.tasks.size > 0) return;
  entry.cleaned = true;
  entry.restoreAbort();
  tracker.transitions.delete(transition);
}

function cancelEntry(entry: TransitionEntry, reason: CancelReason): void {
  for (const task of [...entry.tasks]) {
    task.cancel(reason);
  }
}

function reusedResolvables(transition: Transition): Set<Resolvable> {
  const set = new Set<Resolvable>();

  for (const node of transition.treeChanges('to')) {
    for (const resolvable of node.resolvables) {
      set.add(resolvable);
    }
  }

  return set;
}

function onTransitionRejected(
  tracker: RouterTracker,
  transition: Transition,
  entry: TransitionEntry,
  rejection: Rejection,
): void {
  if (entry.cleaned || entry.tasks.size === 0) return;

  const next = entry.redirectedTo;
  const reused = next ? reusedResolvables(next) : undefined;

  for (const task of [...entry.tasks]) {
    if (next && reused && task.resolvable && reused.has(task.resolvable)) {
      entry.tasks.delete(task);
      entry.resolvables.delete(task.resolvable);
      const nextEntry = ensureTransitionEntry(tracker, next);
      nextEntry.tasks.add(task);
      nextEntry.resolvables.set(task.resolvable, task);
      attachTransitionPromise(tracker, next, nextEntry);
    } else {
      task.cancel(CancelReason.Rejected({ rejection }));
    }
  }

  cleanupTransitionEntry(tracker, transition, entry);
}

function attachTransitionPromise(
  tracker: RouterTracker,
  transition: Transition,
  entry: TransitionEntry,
): void {
  if (entry.promiseAttached) return;
  entry.promiseAttached = true;
  transition.promise.then(undefined, () => {
    onTransitionRejected(
      tracker,
      transition,
      entry,
      Rejection.normalize(transition.error()),
    );
  });
}

function ensureTransitionEntry(
  tracker: RouterTracker,
  transition: Transition,
): TransitionEntry {
  const existing = tracker.transitions.get(transition);

  if (existing) return existing;

  const hadOwnAbort = Object.prototype.hasOwnProperty.call(transition, 'abort');
  const originalAbort = transition.abort;

  const restoreAbort = (): void => {
    if (transition.abort !== wrappedAbort) return;

    if (hadOwnAbort) {
      transition.abort = originalAbort;
    } else {
      Reflect.deleteProperty(transition, 'abort');
    }
  };

  const entry: TransitionEntry = {
    tasks: new Set(),
    resolvables: new Map(),
    restoreAbort,
    redirectedTo: undefined,
    promiseAttached: false,
    cleaned: false,
  };

  const wrappedAbort = function (this: Transition): void {
    originalAbort.call(this);

    if (transition._aborted) {
      cancelEntry(entry, CancelReason.Aborted());
    }
  };

  transition.abort = wrappedAbort;

  tracker.transitions.set(transition, entry);

  return entry;
}

function teardownTracker(router: UIRouter, tracker: RouterTracker): void {
  if (routerTrackers.get(router) !== tracker) return;
  routerTrackers.delete(router);
  tracker.deregisterStart();
  tracker.deregisterCreate();
  tracker.deregisterSuccess();
  tracker.unregisterDispose();
}

function acquireTracker(
  router: UIRouter,
  onDispose: () => void,
): TrackerHandle {
  let tracker = routerTrackers.get(router);

  if (!tracker) {
    const registrations = new Set<() => void>();
    const transitions = new Map<Transition, TransitionEntry>();
    const startedTransitions = new WeakSet<Transition>();
    const committedResolvables = new Map<Resolvable, RunningTask>();

    // SAFETY: core hook registrations return their deregister fn, typed `Function`.
    const deregisterStart = router.transitionService.onStart(
      {},
      (started) => {
        startedTransitions.add(started);
        const alive = redirectChain(started);

        for (const [other, entry] of [...transitions.entries()]) {
          if (
            !alive.has(other) &&
            (startedTransitions.has(other) ||
              originId(other) < originId(started))
          ) {
            cancelEntry(entry, CancelReason.Superseded({ by: started }));
          }
        }
      },
      { priority: TRACKER_PRIORITY },
    ) as Deregister;

    // SAFETY: core hook registrations return their deregister fn, typed `Function`.
    const deregisterCreate = router.transitionService.onCreate(
      {},
      (createdTransition) => {
        const from = createdTransition.redirectedFrom();
        const entry = from ? transitions.get(from) : undefined;

        if (entry) {
          entry.redirectedTo = createdTransition;
        }
      },
      { priority: TRACKER_PRIORITY },
    ) as Deregister;

    // SAFETY: core hook registrations return their deregister fn, typed `Function`.
    const deregisterSuccess = router.transitionService.onSuccess(
      {},
      (succeeded) => {
        const entry = transitions.get(succeeded);

        if (entry) {
          for (const [resolvable, task] of entry.resolvables) {
            entry.tasks.delete(task);
            committedResolvables.set(resolvable, task);
          }

          entry.resolvables.clear();
          cleanupTransitionEntry(created, succeeded, entry);
        }

        if (committedResolvables.size > 0) {
          for (const node of succeeded.treeChanges('exiting')) {
            for (const resolvable of node.resolvables) {
              const task = committedResolvables.get(resolvable);

              if (task) {
                committedResolvables.delete(resolvable);
                task.cancel(
                  CancelReason.StateExited({ state: node.state.name }),
                );
              }
            }
          }
        }
      },
      { priority: TRACKER_PRIORITY },
    ) as Deregister;

    const unregisterDispose = onRouterDispose(router, () => {
      teardownTracker(router, created);

      for (const fn of [...registrations]) {
        fn();
      }

      registrations.clear();
    });

    const created: RouterTracker = {
      registrations,
      transitions,
      startedTransitions,
      committedResolvables,
      deregisterStart,
      deregisterCreate,
      deregisterSuccess,
      unregisterDispose,
    };

    tracker = created;
    routerTrackers.set(router, created);
  }

  tracker.registrations.add(onDispose);

  const release: Deregister = () => {
    tracker.registrations.delete(onDispose);

    if (tracker.registrations.size === 0) {
      teardownTracker(router, tracker);
    }
  };

  return { tracker, release };
}

function removeTaskFromTracker(
  tracker: RouterTracker,
  task: RunningTask,
): void {
  if (task.resolvable) {
    tracker.committedResolvables.delete(task.resolvable);
  }

  for (const [transition, entry] of [...tracker.transitions.entries()]) {
    if (entry.tasks.delete(task)) {
      if (task.resolvable) entry.resolvables.delete(task.resolvable);
      cleanupTransitionEntry(tracker, transition, entry);
    }
  }
}

type SettledOutcome<Out> =
  | { readonly ok: true; readonly value: Out }
  | { readonly ok: false; readonly rejection: Rejection };

interface OutcomeSlot<Out> {
  outcome: SettledOutcome<Out> | undefined;
  resolveP: ((value: Out) => void) | undefined;
  rejectP: ((reason: Rejection) => void) | undefined;
}

function deliverValue<Out>(slot: OutcomeSlot<Out>, value: Out): void {
  slot.outcome = { ok: true, value };
  slot.resolveP?.(value);
}

function deliverRejection<Out>(
  slot: OutcomeSlot<Out>,
  rejection: Rejection,
): void {
  slot.outcome = { ok: false, rejection };
  slot.rejectP?.(rejection);
}

function settleOutcome<A, E, Out>(
  exit: Exit.Exit<A, E>,
  hasError: boolean,
  mapSuccess: (value: A) => Out,
  slot: OutcomeSlot<Out>,
): void {
  if (Exit.isSuccess(exit)) {
    try {
      deliverValue(slot, mapSuccess(exit.value));
    } catch (error) {
      deliverRejection(slot, Rejection.errored(error));
    }

    return;
  }

  deliverRejection(
    slot,
    hasError ? Rejection.errored(exit.cause) : Rejection.aborted(),
  );
}

function preflightRejection(
  closed: boolean,
  closeLabel: string,
  router: UIRouter,
  transition: Transition,
): Rejection | undefined {
  if (router._disposed) {
    return Rejection.aborted(
      `UIRouter instance #${router.$id} has been stopped (disposed)`,
    );
  }

  if (closed) return Rejection.aborted(closeLabel);

  if (transition._aborted) return Rejection.aborted();

  return undefined;
}

/** Creates a scoped transition-aware Effect runner and attaches a router registration whose lifecycle matches the caller's Scope. */
export function registerScoped<R>(
  router: UIRouter,
  closeLabel: string,
  attach: (runner: ScopedRunner<R>) => Deregister,
): Effect.Effect<void, never, Scope.Scope | R> {
  return Effect.gen(function* () {
    const runFork = yield* makeDetachedRuntime<R>();
    const activeTasks = new Set<RunningTask>();

    const deregisterSlot: DeregisterSlot = { current: undefined };

    let closed = false;

    const cancelAll = (reason: CancelReason): void => {
      for (const task of [...activeTasks]) {
        task.cancel(reason);
      }
    };

    const { tracker, release } = acquireTracker(router, () => {
      closed = true;
      deregisterSlot.current?.();
      cancelAll(CancelReason.Disposed());
    });

    // Added after FiberSet.makeRuntime so LIFO runs this finalizer before FiberSet interrupts fibers.
    yield* Effect.addFinalizer(() =>
      Effect.suspend(() => {
        closed = true;
        release();
        deregisterSlot.current?.();

        const fibers: Fiber.Fiber<unknown, unknown>[] = [];

        for (const task of [...activeTasks]) {
          const running = task.fiber();

          if (running) fibers.push(running);
          task.cancel(CancelReason.ScopeClosed({ label: closeLabel }));
        }

        return fibers.length > 0 ? Fiber.interruptAll(fibers) : Effect.void;
      }),
    );

    const run = <A, E, Out>(
      transition: Transition,
      effect: Effect.Effect<A, E, R>,
      mapSuccess: (value: A) => Out,
      resolvable?: Resolvable,
    ): Out | Promise<Out> => {
      const early = preflightRejection(closed, closeLabel, router, transition);

      if (early) return early.toPromise();

      const slot: OutcomeSlot<Out> = {
        outcome: undefined,
        resolveP: undefined,
        rejectP: undefined,
      };

      const fiberBox: FiberSlot = {
        current: undefined,
      };

      let hasError = false;
      let cancelled = false;
      let fiberDone = false;

      const task: RunningTask = {
        resolvable,
        fiber: () => fiberBox.current,
        cancel: (reason) => {
          if (slot.outcome) return;
          cancelled = true;
          activeTasks.delete(task);
          removeTaskFromTracker(tracker, task);
          deliverRejection(slot, rejectionForCancel(reason, router));

          if (fiberBox.current) {
            Effect.runFork(Fiber.interrupt(fiberBox.current));
          }
        },
      };

      const entry = ensureTransitionEntry(tracker, transition);
      activeTasks.add(task);
      entry.tasks.add(task);

      if (resolvable) entry.resolvables.set(resolvable, task);

      const observed = effect.pipe(
        Effect.tapError(() =>
          Effect.sync(() => {
            hasError = true;
          }),
        ),
        Effect.tapDefect(() =>
          Effect.sync(() => {
            hasError = true;
          }),
        ),
        Effect.onExit((exit) =>
          Effect.sync(() => {
            fiberDone = true;

            if (slot.outcome) return;
            activeTasks.delete(task);
            removeTaskFromTracker(tracker, task);
            settleOutcome(exit, hasError, mapSuccess, slot);
          }),
        ),
      );

      fiberBox.current = runFork(Effect.exit(observed));

      if (cancelled && !fiberDone) {
        Effect.runFork(Fiber.interrupt(fiberBox.current));
      }

      if (slot.outcome) {
        return slot.outcome.ok
          ? slot.outcome.value
          : slot.outcome.rejection.toPromise();
      }

      attachTransitionPromise(tracker, transition, entry);

      return new Promise<Out>((resolve, reject) => {
        slot.resolveP = resolve;
        slot.rejectP = reject;
      });
    };

    deregisterSlot.current = attach({ run });
  });
}

/** Registers a post-settle hook (`onSuccess` or `onError`) whose failures are logged rather than thrown into core. */
export function registerSettledHook<A, E, R>(
  router: UIRouter,
  kind: 'onSuccess' | 'onError',
  criteria: HookMatchCriteria,
  callback: (transition: Transition) => Effect.Effect<A, E, R>,
  options?: HookRegOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  return Effect.gen(function* () {
    const runFork = yield* makeDetachedRuntime<R>();
    const fibers = new Set<Fiber.Fiber<unknown, unknown>>();

    let closed = false;

    // SAFETY: core hook registrations return their deregister fn, typed `Function`.
    const deregister = router.transitionService[kind](
      criteria,
      (transition: Transition) => {
        let hasError = false;
        let done = false;

        const fiberBox: FiberSlot = { current: undefined };

        const observed = Effect.suspend(() => callback(transition)).pipe(
          Effect.tapError(() =>
            Effect.sync(() => {
              hasError = true;
            }),
          ),
          Effect.tapDefect(() =>
            Effect.sync(() => {
              hasError = true;
            }),
          ),
        );

        const wrapped = Effect.flatMap(Effect.exit(observed), (exit) =>
          Exit.isFailure(exit) && hasError
            ? Effect.logError(kind, exit.cause)
            : Effect.void,
        ).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              done = true;

              if (fiberBox.current) fibers.delete(fiberBox.current);
            }),
          ),
        );

        fiberBox.current = runFork(wrapped);

        if (!closed && !done) {
          fibers.add(fiberBox.current);
        }
      },
      options,
    ) as Deregister;

    const interruptAllRunning = (): void => {
      for (const fiber of [...fibers]) {
        Effect.runFork(Fiber.interrupt(fiber));
      }

      fibers.clear();
    };

    const unregisterDispose = onRouterDispose(router, () => {
      closed = true;
      deregister();
      interruptAllRunning();
    });

    // Added after FiberSet.makeRuntime so this finalizer runs first (LIFO).
    yield* Effect.addFinalizer(() =>
      Effect.suspend(() => {
        closed = true;
        unregisterDispose();
        deregister();
        const running = [...fibers];
        fibers.clear();

        return running.length > 0 ? Fiber.interruptAll(running) : Effect.void;
      }),
    );
  });
}
