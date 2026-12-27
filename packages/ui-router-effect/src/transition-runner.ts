import {
  Cause,
  Context,
  Data,
  Effect,
  Exit,
  Fiber,
  FiberSet,
  Tracer,
} from 'effect';
import type { Scope } from 'effect';

import { rejectionOf } from '@repo/router-events/thrown';
import type { RouterRejection } from '@repo/router-types';

import type {
  HookCriteria,
  HookRegistrationOptions,
  HookRouter,
  HookTransition,
  ResolveResolvable,
} from './hook-types.js';
import { recordCause } from './cause.js';
import { noteSettled } from './navigation.js';
import { onRouterDispose } from './router-dispose.js';

type Deregister = () => void;

export type TaskMode = 'hook' | 'wait-resolve' | 'nowait-resolve';

type CancelReason =
  | { readonly _tag: 'Aborted' }
  | { readonly _tag: 'Disposed' }
  | { readonly _tag: 'Ignored' }
  | { readonly _tag: 'Superseded'; readonly by: HookTransition }
  | { readonly _tag: 'ScopeClosed'; readonly label: string }
  | { readonly _tag: 'StateExited'; readonly state: string }
  | { readonly _tag: 'Rejected'; readonly rejection: RouterRejection };

const CancelReason = Data.taggedEnum<CancelReason>();

interface RunningTask {
  readonly resolvable: ResolveResolvable | undefined;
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

const routerTrackers = new WeakMap<HookRouter, RouterTracker>();

// The state each committed `NOWAIT` resolvable belongs to, for the reason it is cancelled with.
const committedStates = new WeakMap<ResolveResolvable, string>();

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

/** A router's own `Rejection` class: the cancellations it builds. */
interface RejectionFactory {
  new (...args: never[]): RouterRejection;
  superseded(detail?: HookTransition): RouterRejection;
  aborted(detail?: string): RouterRejection;
  ignored(): RouterRejection;
}

/** A rejection as either core builds it: an instance of the class holding the factories. */
interface BuiltRejection extends RouterRejection {
  readonly constructor: RejectionFactory;
}

const ABSTRACT_TARGET = {
  $to: () => ({ self: { abstract: true }, name: '' }),
};

// Both cores' `Transition.error()` answers an abstract target with a new `Rejection` before it reads anything else.
function rejectionsOf(transition: HookTransition): RejectionFactory {
  // SAFETY: failure-model.spec.ts pins this on `@uirouter/core`, its peer floor and `ui-router-runtime`.
  const probe = transition.error as (
    this: typeof ABSTRACT_TARGET,
  ) => BuiltRejection;

  return probe.call(ABSTRACT_TARGET).constructor;
}

// What a cancelled resolve rejected with, as distinct from what one failed with.
const cancellations = new WeakSet();

/** Whether `reason` is what a cancelled Effect resolve rejected with. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a promise rejection reason
export function isCancellation(reason: unknown): boolean {
  // SAFETY: `WeakSet.has` answers `false` for a value it can't hold.
  return cancellations.has(reason as object);
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- core's hook and resolve pipelines reject with Errors, failure values and Rejections
function silentReject(reason: unknown): Promise<never> {
  // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- core's hook and resolve pipelines reject with failure values and Rejections
  const promise = Promise.reject(reason);
  promise.catch(() => {});

  return promise;
}

/**
 * The value a failed Effect rejects with: what it failed with, or for a defect
 * what it died with. A `Rejection` would pass through both cores'
 * `Rejection.normalize` as the router's own, so one is wrapped.
 */
function failureOf(
  cause: Cause.Cause<unknown>,
  transition: HookTransition,
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- the value an Effect failed or died with
): unknown {
  const value = Cause.squash(cause);

  // `rejectionOf` reads a rejection's exact shape; core's `normalize` goes by the class, so a tagged one counts too.
  const isRejection =
    rejectionOf(value) !== undefined ||
    value instanceof rejectionsOf(transition);

  const failure = isRejection
    ? new Error('An Effect failed with a transition Rejection', {
        cause: value,
      })
    : value;

  recordCause(failure, cause);

  return failure;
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

function ignoredReason(transition: HookTransition): string | undefined {
  try {
    // SAFETY: router-types.types.ts pins `_ignoredReason` on both cores' `Transition`.
    return (
      transition as HookTransition & { _ignoredReason(): string | undefined }
    )._ignoredReason();
  } catch {
    // The `date` type throws on `null`: not known to be the same navigation, so a different one.
    return undefined;
  }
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

function rejectionForCancel(
  reason: CancelReason,
  router: HookRouter,
  transition: HookTransition,
): RouterRejection {
  const rejections = rejectionsOf(transition);

  const rejection = CancelReason.$match(reason, {
    Aborted: () => rejections.aborted(),
    Ignored: () => rejections.ignored(),
    Disposed: () =>
      rejections.aborted(
        `UIRouter instance #${router.$id} has been stopped (disposed)`,
      ),
    Superseded: ({ by }) => rejections.superseded(by),
    ScopeClosed: ({ label }) => rejections.aborted(label),
    StateExited: ({ state }) => rejections.aborted(`State '${state}' exited`),
    Rejected: ({ rejection: settled }) => settled,
  });

  cancellations.add(rejection);

  return rejection;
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

/** Settles the navigations older than `succeeded` that still hold an Effect hook or resolve. */
function cancelOlder(
  router: HookRouter,
  transitions: Map<HookTransition, TransitionEntry>,
  startedTransitions: WeakSet<HookTransition>,
  succeeded: HookTransition,
): void {
  for (const [other, older] of [...transitions.entries()]) {
    // The one in flight started since, a microtask before its `onStart` hooks: it is the router's to settle.
    if (
      other === router.globals.transition ||
      originId(other) >= originId(succeeded)
    )
      continue;

    const ignored = ignoredReason(other);

    // To where the router was: it never starts, and the router ignores it when its hooks finish.
    if (ignored === 'SameAsCurrent') continue;

    // The reason is by what is in flight, which a navigation started since has replaced.
    if (
      ignored === 'SameAsPending' &&
      router.globals.transition === succeeded
    ) {
      // The same navigation again: left to run, it would enter the state a second time.
      noteSettled(other);
      cancelEntry(older, CancelReason.Ignored());
    } else {
      cancelEntry(older, CancelReason.Superseded({ by: succeeded }));

      // A plain `onBefore` hook can swallow a resolve's cancellation: the flag stops it starting. After the cancel, whose rejection stands.
      // One that has started is superseded already, and the router reads the flag first.
      if (!startedTransitions.has(other)) other.abort();
    }
  }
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
          // One still in its `onBefore` hooks can yet start, and then wins: only a success stops it.
          if (alive.has(other) || !startedTransitions.has(other)) continue;

          cancelEntry(entry, CancelReason.Superseded({ by: started }));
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
        cancelOlder(router, transitions, startedTransitions, succeeded);

        const entry = transitions.get(succeeded);

        if (entry) {
          for (const [resolvable, task] of entry.resolvables) {
            entry.tasks.delete(task);
            committedResolvables.set(resolvable, task);
          }

          entry.resolvables.clear();
          cleanupTransitionEntry(created, succeeded, entry);
        }

        if (committedResolvables.size === 0) return;

        const kept = new Set<ResolveResolvable>();

        for (const node of succeeded.treeChanges('to')) {
          for (const resolvable of node.resolvables!) {
            kept.add(resolvable);

            if (committedResolvables.has(resolvable)) {
              committedStates.set(resolvable, node.state.name);
            }
          }
        }

        // Not the `exiting` list: a navigation that began before the one that committed the resolve never had its state to exit.
        for (const [resolvable, task] of [...committedResolvables]) {
          if (kept.has(resolvable)) continue;

          committedResolvables.delete(resolvable);
          task.cancel(
            CancelReason.StateExited({
              state: committedStates.get(resolvable)!,
            }),
          );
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
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Promise reject callback passes failure values and Rejections
  rejectP: ((reason: unknown) => void) | undefined;
}

function deliverValue<Out>(slot: OutcomeSlot<Out>, value: Out): void {
  slot.outcome = { ok: true, value };
  slot.resolveP?.(value);
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- core's hook and resolve pipelines reject with failure values and Rejections
function deliverRejection<Out>(slot: OutcomeSlot<Out>, reason: unknown): void {
  slot.outcome = { ok: false, reason };
  slot.rejectP?.(reason);
}

// A rejection, not a value: the router then skips the resolves that depend on this one.
function cancelledResolve(
  mode: TaskMode,
  reason: CancelReason,
  router: HookRouter,
  transition: HookTransition,
): RouterRejection {
  // A plain hook can swallow what `getAsync` rejects with; the abort flag still stops the transition.
  if (mode === 'wait-resolve' && CancelReason.$is('ScopeClosed')(reason)) {
    transition.abort();
  }

  return rejectionForCancel(reason, router, transition);
}

function deliverCancel<Out>(
  mode: TaskMode,
  reason: CancelReason,
  router: HookRouter,
  transition: HookTransition,
  slot: OutcomeSlot<Out>,
): void {
  // Settled here as ignored or superseded: the router's own supersede check passes a transition still in its `onBefore` hooks.
  if (
    mode === 'hook' &&
    !CancelReason.$is('Ignored')(reason) &&
    !CancelReason.$is('Superseded')(reason)
  ) {
    // SAFETY: lifecycle hooks accept `boolean | undefined` (`false` aborts on scope close; `undefined` defers to core's not-current check).
    deliverValue(
      slot,
      (CancelReason.$is('ScopeClosed')(reason) ? false : undefined) as Out,
    );

    return;
  }

  deliverRejection(slot, cancelledResolve(mode, reason, router, transition));
}

function settleOutcome<A, E, Out>(
  mode: TaskMode,
  router: HookRouter,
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
    deliverRejection(slot, failureOf(exit.cause, transition));

    return;
  }

  if (mode === 'hook') {
    // SAFETY: lifecycle hooks accept `false` to abort via core's native `Rejection.aborted`.
    deliverValue(slot, false as Out);

    return;
  }

  // The Effect interrupted itself.
  if (mode === 'wait-resolve') transition.abort();

  deliverRejection(
    slot,
    rejectionForCancel(CancelReason.Aborted(), router, transition),
  );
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
    return CancelReason.Superseded({
      by: router.globals.transition ?? transition,
    });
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
      // The router checks a hook's transition itself; it calls a `resolveFn` unchecked.
      if (mode !== 'hook') {
        const earlyReason = preflightCancelReason(
          mode,
          closed,
          closeLabel,
          router,
          transition,
          tracker,
        );

        if (earlyReason) {
          return silentReject(
            cancelledResolve(mode, earlyReason, router, transition),
          );
        }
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
            settleOutcome(
              mode,
              router,
              transition,
              exit,
              hasError,
              mapSuccess,
              slot,
            );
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

        if (done) return;

        if (closed) {
          // The hook's own first step disposed the router or closed the scope.
          Effect.runFork(Fiber.interrupt(fiberBox.current));
        } else {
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
