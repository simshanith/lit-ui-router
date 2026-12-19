import { Context, Data, Effect, Exit, Fiber, FiberSet, Tracer } from 'effect';
import type { Scope } from 'effect';

import type { RouterRejection } from '@repo/router-types';
import * as RejectType from '@repo/transition-status/transition-reject-type';

import type {
  HookCriteria,
  HookRegistrationOptions,
  HookRouter,
  HookTransition,
  ResolveResolvable,
} from './hook-types.js';

type Deregister = () => void;

export type TaskMode = 'hook' | 'wait-resolve' | 'nowait-resolve';

type CancelReason =
  | { readonly _tag: 'Aborted' }
  | { readonly _tag: 'Disposed' }
  | { readonly _tag: 'Superseded'; readonly by: HookTransition }
  | { readonly _tag: 'ScopeClosed'; readonly label: string }
  | { readonly _tag: 'StateExited'; readonly state: string }
  | { readonly _tag: 'Rejected'; readonly rejection: RouterRejection };

const CancelReason = Data.taggedEnum<CancelReason>();

interface RunningTask {
  readonly resolvable?: ResolveResolvable;
  readonly cancel: (reason: CancelReason) => void;
  readonly fiber: () => Fiber.Fiber<unknown, unknown> | undefined;
}

interface TransitionEntry {
  readonly tasks: Set<RunningTask>;
  readonly resolvables: Map<ResolveResolvable, RunningTask>;
  readonly restoreAbort: () => void;
  redirectedTo: HookTransition | undefined;
  promiseAttached: boolean;
  cleaned: boolean;
}

interface RouterTracker {
  readonly registrations: Set<() => void>;
  readonly transitions: Map<HookTransition, TransitionEntry>;
  readonly startedTransitions: WeakSet<HookTransition>;
  readonly committedResolvables: Map<ResolveResolvable, RunningTask>;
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
    transition: HookTransition,
    mode: TaskMode,
    effect: Effect.Effect<A, E, R>,
    mapSuccess: (value: A) => Out,
    resolvable?: ResolveResolvable,
  ) => Out | Promise<Out>;
}

const TRACKER_PRIORITY = Number.MAX_SAFE_INTEGER;

const routerDisposers = new WeakMap<HookRouter, Set<() => void>>();

const routerTrackers = new WeakMap<HookRouter, RouterTracker>();

let nextRejectionId = 0;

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

const REJECTION_BRAND = Symbol.for('@uirouter/rejection');

class CancellationRejection implements RouterRejection {
  static {
    // @repo/router-events' brand (#2667), set once on the prototype like ui-router-runtime's Rejection.
    Reflect.set(CancellationRejection.prototype, REJECTION_BRAND, true);
  }

  readonly $id: number;
  readonly type: typeof RejectType.SUPERSEDED | typeof RejectType.ABORTED;
  readonly message: string;
  readonly detail: string | HookTransition | undefined;
  readonly #detailText: string;

  constructor(
    type: typeof RejectType.SUPERSEDED | typeof RejectType.ABORTED,
    message: string,
    detail?: string | HookTransition,
    detailText = 'undefined',
  ) {
    this.$id = nextRejectionId++;
    this.type = type;
    this.message = message;
    this.detail = detail;
    this.#detailText = detailText;
  }

  toString(): string {
    return `Transition Rejection($id: ${this.$id} type: ${this.type}, message: ${this.message}, detail: ${this.#detailText})`;
  }
}

function createCancellationRejection(
  type: typeof RejectType.SUPERSEDED | typeof RejectType.ABORTED,
  message: string,
  detail?: string | HookTransition,
  detailText = 'undefined',
): RouterRejection {
  return new CancellationRejection(type, message, detail, detailText);
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- core's hook and resolve pipelines reject with Effect Causes, Errors, and Rejections
function silentReject(reason: unknown): Promise<never> {
  // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- core's hook and resolve pipelines reject with Effect Causes and Rejections
  const promise = Promise.reject(reason);
  promise.catch(() => {});

  return promise;
}

function onRouterDispose(router: HookRouter, cleanup: () => void): Deregister {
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

function redirectChain(transition: HookTransition): Set<HookTransition> {
  const chain = new Set<HookTransition>();
  let current: HookTransition | null = transition;

  while (current && !chain.has(current)) {
    chain.add(current);
    current = current.redirectedFrom();
  }

  return chain;
}

// A redirect gets a fresh `$id`, so navigations are ordered by the `$id` each one began with.
function originId(transition: HookTransition): number {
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

function rejectionForNowaitCancel(
  reason: CancelReason,
  router: HookRouter,
): RouterRejection {
  return CancelReason.$match(reason, {
    Aborted: () =>
      createCancellationRejection(
        RejectType.ABORTED,
        'The transition has been aborted',
      ),
    Disposed: () => {
      const detail = `UIRouter instance #${router.$id} has been stopped (disposed)`;

      return createCancellationRejection(
        RejectType.ABORTED,
        'The transition has been aborted',
        detail,
        detail,
      );
    },
    Superseded: ({ by }) =>
      createCancellationRejection(
        RejectType.SUPERSEDED,
        'The transition has been superseded by a different transition',
        by,
        `Transition#${by.$id}`,
      ),
    ScopeClosed: ({ label }) =>
      createCancellationRejection(
        RejectType.ABORTED,
        'The transition has been aborted',
        label,
        label,
      ),
    StateExited: ({ state }) => {
      const detail = `State '${state}' exited`;

      return createCancellationRejection(
        RejectType.ABORTED,
        'The transition has been aborted',
        detail,
        detail,
      );
    },
    Rejected: ({ rejection }) => rejection,
  });
}

function cleanupTransitionEntry(
  tracker: RouterTracker,
  transition: HookTransition,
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

function reusedResolvables(transition: HookTransition): Set<ResolveResolvable> {
  const set = new Set<ResolveResolvable>();

  for (const node of transition.treeChanges('to')) {
    for (const resolvable of node.resolvables!) {
      set.add(resolvable);
    }
  }

  return set;
}

function onTransitionRejected(
  tracker: RouterTracker,
  transition: HookTransition,
  entry: TransitionEntry,
  rejection: RouterRejection,
): void {
  if (entry.cleaned || entry.tasks.size === 0) return;

  const next = entry.redirectedTo;

  const reused =
    next && entry.resolvables.size > 0 ? reusedResolvables(next) : undefined;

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
  transition: HookTransition,
  entry: TransitionEntry,
): void {
  if (entry.promiseAttached) return;
  entry.promiseAttached = true;
  transition.promise.then(undefined, () => {
    onTransitionRejected(tracker, transition, entry, transition.error()!);
  });
}

function ensureTransitionEntry(
  tracker: RouterTracker,
  transition: HookTransition,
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

  const wrappedAbort = function (this: HookTransition): void {
    originalAbort.call(this);

    if (transition._aborted) {
      cancelEntry(entry, CancelReason.Aborted());
    }
  };

  transition.abort = wrappedAbort;

  tracker.transitions.set(transition, entry);

  return entry;
}

function teardownTracker(router: HookRouter, tracker: RouterTracker): void {
  if (routerTrackers.get(router) !== tracker) return;
  routerTrackers.delete(router);
  tracker.deregisterStart();
  tracker.deregisterCreate();
  tracker.deregisterSuccess();
  tracker.unregisterDispose();
}

function acquireTracker(
  router: HookRouter,
  onDispose: () => void,
): TrackerHandle {
  let tracker = routerTrackers.get(router);

  if (!tracker) {
    const registrations = new Set<() => void>();
    const transitions = new Map<HookTransition, TransitionEntry>();
    const startedTransitions = new WeakSet<HookTransition>();
    const committedResolvables = new Map<ResolveResolvable, RunningTask>();

    // SAFETY: core hook registrations return their deregister fn, typed `Function`.
    const deregisterStart = router.transitionService.onStart(
      {},
      (started) => {
        startedTransitions.add(started);
        const alive = redirectChain(started);

        for (const [other, entry] of [...transitions.entries()]) {
          if (alive.has(other)) continue;

          if (startedTransitions.has(other)) {
            cancelEntry(entry, CancelReason.Superseded({ by: started }));
          } else if (originId(other) < originId(started)) {
            // BEFORE-phase transitions skip core's RUN-only supersede check, so aborting stops them natively.
            other.abort();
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
            for (const resolvable of node.resolvables!) {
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
  | { readonly ok: false; readonly reason: unknown };

interface OutcomeSlot<Out> {
  outcome: SettledOutcome<Out> | undefined;
  resolveP: ((value: Out) => void) | undefined;
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Promise reject callback passes Effect Causes, Errors, and Rejections
  rejectP: ((reason: unknown) => void) | undefined;
}

function deliverValue<Out>(slot: OutcomeSlot<Out>, value: Out): void {
  slot.outcome = { ok: true, value };
  slot.resolveP?.(value);
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- core's hook and resolve pipelines reject with Effect Causes, Errors, and Rejections
function deliverRejection<Out>(slot: OutcomeSlot<Out>, reason: unknown): void {
  slot.outcome = { ok: false, reason };
  slot.rejectP?.(reason);
}

function deliverCancel<Out>(
  mode: TaskMode,
  reason: CancelReason,
  router: HookRouter,
  transition: HookTransition,
  slot: OutcomeSlot<Out>,
): void {
  if (mode === 'nowait-resolve') {
    deliverRejection(slot, rejectionForNowaitCancel(reason, router));

    return;
  }

  if (mode === 'wait-resolve') {
    if (CancelReason.$is('Rejected')(reason)) {
      deliverRejection(slot, reason.rejection);

      return;
    }

    if (CancelReason.$is('ScopeClosed')(reason)) {
      transition.abort();
    }

    // SAFETY: returning `undefined` lets core's `getNotCurrentRejection()` reject with native ABORTED/SUPERSEDED.
    deliverValue(slot, undefined as Out);

    return;
  }

  // SAFETY: lifecycle hooks accept `boolean | undefined` (`false` aborts on scope close; `undefined` defers to core's not-current check).
  deliverValue(
    slot,
    (CancelReason.$is('ScopeClosed')(reason) ? false : undefined) as Out,
  );
}

function settleOutcome<A, E, Out>(
  mode: TaskMode,
  transition: HookTransition,
  exit: Exit.Exit<A, E>,
  hasError: boolean,
  mapSuccess: (value: A) => Out,
  slot: OutcomeSlot<Out>,
): void {
  if (Exit.isSuccess(exit)) {
    try {
      deliverValue(slot, mapSuccess(exit.value));
    } catch (error) {
      deliverRejection(slot, error);
    }

    return;
  }

  if (hasError) {
    deliverRejection(slot, exit.cause);

    return;
  }

  if (mode === 'nowait-resolve') {
    deliverRejection(
      slot,
      createCancellationRejection(
        RejectType.ABORTED,
        'The transition has been aborted',
      ),
    );

    return;
  }

  if (mode === 'wait-resolve') {
    transition.abort();
    // SAFETY: returning `undefined` after `transition.abort()` lets core reject ABORTED natively.
    deliverValue(slot, undefined as Out);

    return;
  }

  // SAFETY: lifecycle hooks accept `false` to abort via core's native `Rejection.aborted`.
  deliverValue(slot, false as Out);
}

function preflightCancelReason(
  mode: TaskMode,
  closed: boolean,
  closeLabel: string,
  router: HookRouter,
  transition: HookTransition,
  tracker: RouterTracker,
): CancelReason | undefined {
  if (router._disposed) return CancelReason.Disposed();

  if (closed) return CancelReason.ScopeClosed({ label: closeLabel });

  if (transition._aborted) return CancelReason.Aborted();

  if (
    mode === 'wait-resolve' &&
    tracker.startedTransitions.has(transition) &&
    !transition.isActive()
  ) {
    return CancelReason.Superseded({ by: transition });
  }

  return undefined;
}

/** Creates a scoped transition-aware Effect runner and attaches a router registration whose lifecycle matches the caller's Scope. */
export function registerScoped<R>(
  router: HookRouter,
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
      transition: HookTransition,
      mode: TaskMode,
      effect: Effect.Effect<A, E, R>,
      mapSuccess: (value: A) => Out,
      resolvable?: ResolveResolvable,
    ): Out | Promise<Out> => {
      const earlyReason = preflightCancelReason(
        mode,
        closed,
        closeLabel,
        router,
        transition,
        tracker,
      );

      if (earlyReason) {
        const earlySlot: OutcomeSlot<Out> = {
          outcome: undefined,
          resolveP: undefined,
          rejectP: undefined,
        };

        deliverCancel(mode, earlyReason, router, transition, earlySlot);

        return earlySlot.outcome!.ok
          ? earlySlot.outcome!.value
          : silentReject(earlySlot.outcome!.reason);
      }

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
          deliverCancel(mode, reason, router, transition, slot);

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
            settleOutcome(mode, transition, exit, hasError, mapSuccess, slot);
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
          : silentReject(slot.outcome.reason);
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
  router: HookRouter,
  kind: 'onSuccess' | 'onError',
  criteria: HookCriteria,
  callback: (transition: HookTransition) => Effect.Effect<A, E, R>,
  options?: HookRegistrationOptions,
): Effect.Effect<void, never, Scope.Scope | R> {
  return Effect.gen(function* () {
    const runFork = yield* makeDetachedRuntime<R>();
    const fibers = new Set<Fiber.Fiber<unknown, unknown>>();

    let closed = false;

    // SAFETY: core hook registrations return their deregister fn, typed `Function`.
    const deregister = router.transitionService[kind](
      criteria,
      (transition: HookTransition) => {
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
