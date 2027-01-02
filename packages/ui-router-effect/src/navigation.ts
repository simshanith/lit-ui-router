import { type Cause, Data, Effect } from 'effect';

import {
  type RouteSnapshot,
  type SnapshotRouter,
  snapshotRoute,
} from '@repo/route-snapshot';
import { defaultRedaction, redactParams } from '@repo/router-events/redaction';
import type { Redaction } from '@repo/router-events/schema';
import {
  invalidOf,
  rejectionMessageOf,
  rejectionOf,
} from '@repo/router-events/thrown';
import type {
  RouterDeregisterFn,
  RouterParams,
  RouterRejection,
  RouterStateOrName,
  RouterTransition,
} from '@repo/router-types';
import * as RejectType from '@repo/transition-status/transition-reject-type';

import { causeOf } from './cause.js';
import type { TypedRouteSnapshot } from './route-types.js';

/**
 * A transition with the lifecycle hooks and redirect/ignore metadata {@link go}
 * reads. Both `@uirouter/core`'s and `ui-router-runtime`'s `Transition` satisfy
 * it.
 */
export interface GoTransition extends RouterTransition {
  /** Registers a hook that runs when this transition succeeds. */
  onSuccess(
    criteria: Record<string, never>,
    callback: (transition: RouterTransition) => void,
  ): RouterDeregisterFn;
  /** Registers a hook that runs when this transition fails. */
  onError(
    criteria: Record<string, never>,
    callback: () => void,
  ): RouterDeregisterFn;
  /** The transition this one was redirected from, or `null` when not a redirect. */
  redirectedFrom(): GoTransition | null;
}

/** Both cores' internal member, kept out of the published {@link GoTransition}. */
interface IgnorableTransition extends GoTransition {
  _ignoredReason(): 'SameAsCurrent' | 'SameAsPending' | undefined;
}

// SAFETY: router-types.types.ts pins `_ignoredReason` on both cores' `Transition`.
const ignoredReason = (transition: GoTransition) =>
  (transition as IgnorableTransition)._ignoredReason();

/** Whether `created` repeats the transition in flight. Never throws: an error in an `onCreate` hook reaches the caller of `stateService.go`. */
function repeatsPending(created: GoTransition): boolean {
  try {
    return ignoredReason(created) === 'SameAsPending';
  } catch {
    // The `date` type throws on `null`; the same check in `onBefore` rejects the navigation.
    return false;
  }
}

/**
 * Whether the router is at the state and parameters `transition` leads to. As in
 * the router's ignore check, neither the state nor the values are looked up again:
 * a state can be deregistered since, and a default can have changed.
 */
function isThere(router: GoRouter, transition: GoTransition): boolean {
  const { $current, current, params } = router.globals;

  if (current !== transition.to()) return false;

  const target = transition.params();

  // By id, as the values are: a child's declaration of a param replaces its parent's.
  const schema = new Map(
    $current.path
      .flatMap((state) => Object.values(state.params))
      .map((param) => [param.id, param]),
  );

  try {
    return [...schema.values()].every((param) =>
      // SAFETY: the runtime's params have `equals`, and all of core's types do.
      (param.equals ? param : param.type).equals!(
        target[param.id],
        params[param.id],
      ),
    );
  } catch {
    // The `date` type throws on `null`.
    return false;
  }
}

type PrioritizedHook = (
  criteria: Record<string, never>,
  callback: (transition: GoTransition) => void,
  options: { readonly priority: number },
) => RouterDeregisterFn;

/** Both cores' hooks with a priority, kept out of the published {@link GoRouter}. */
interface Prioritized {
  readonly onCreate: PrioritizedHook;
  readonly onBefore: PrioritizedHook;
}

/**
 * Navigation options forwarded to `router.stateService.go`. Both
 * `@uirouter/core`'s and `ui-router-runtime`'s `TransitionOptions` accept it.
 */
export interface GoTransitionOptions {
  /** Whether to update the URL (`'replace'` replaces the current history entry). */
  readonly location?: boolean | 'replace';
  /** Base state for resolving a relative target state name. */
  readonly relative?: RouterStateOrName;
  /** Whether to inherit parameter values from the current state. */
  readonly inherit?: boolean;
  /** Kept for compatibility with `@uirouter/core`. */
  readonly notify?: boolean;
  /** Reloads all states (`true`), or the named state and its descendants. */
  readonly reload?: boolean | RouterStateOrName;
  /** Arbitrary custom data readable from transition hooks. */
  readonly custom?: unknown;
  /** Whether this transition may supersede an already in-flight transition. */
  readonly supercede?: boolean;
  /** Origin of the transition. */
  readonly source?: 'sref' | 'url' | 'redirect' | 'otherwise' | 'unknown';
}

/** The options {@link go} takes: the router's own, and `redaction`, which the router never receives. */
export interface GoOptions extends GoTransitionOptions {
  /**
   * What an error's `toJSON()` shows, in the shape `ui-router-devtools` and
   * `ui-router-otel` take. By default every param value but `null` is
   * `'[redacted]'` and the message is kept. `params` lists the keys whose values are shown, or is `'all'`;
   * showing values is at your own risk, and a large one is written whole. The
   * message can contain a param value; `messages: false` leaves it out. A redaction
   * that can't be read hides the param values and the message.
   */
  readonly redaction?: Partial<Redaction>;
}

/**
 * The promise returned by `router.stateService.go`, carrying the created
 * transition when the router started one.
 */
export type GoTransitionPromise = Promise<unknown> & {
  /** The transition started by `go`, absent on early rejections. */
  readonly transition?: GoTransition;
};

/**
 * The router surface {@link go} reads; `@uirouter/core`'s `UIRouter`,
 * `UIRouterLit`, and `ui-router-runtime`'s headless `UIRouter` all satisfy it.
 */
export interface GoRouter extends SnapshotRouter {
  /** The router's current state, params, history, and in-flight transition. */
  readonly globals: SnapshotRouter['globals'] & {
    /** The transition currently in flight, if any. */
    readonly transition?: GoTransition | null | undefined;
  };
  /** The router's state service, used to start each navigation. */
  readonly stateService: {
    /** Navigates to `to` with optional `params` and `options`. */
    go(
      to: RouterStateOrName,
      params?: RouterParams,
      options?: GoTransitionOptions,
    ): GoTransitionPromise;
  };
  /** The router's transition service, used to track redirected transitions. */
  readonly transitionService: {
    /** Registers a hook that runs whenever a new transition is created. */
    onCreate(
      criteria: Record<string, never>,
      callback: (transition: GoTransition) => void,
    ): RouterDeregisterFn;
  };
}

let syntheticRejectionId = 0;

function createRejection(
  type: RouterRejection['type'],
  message: string,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- non-Rejection thrown value is unknown
  detail?: unknown,
): RouterRejection {
  const $id = --syntheticRejectionId;

  return {
    $id,
    type,
    message,
    detail,
    toString() {
      return `Transition Rejection($id: ${$id} type: ${type}, message: ${message})`;
    },
  };
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- promise rejection value is unknown
function normalizeRejection(value: unknown): RouterRejection {
  return (
    rejectionOf(value) ??
    createRejection(RejectType.ERROR, 'The transition errored', value)
  );
}

/** What a {@link GoError} serializes to: plain data, never the live transition. */
export interface GoErrorJson {
  /** The error's discriminant tag. */
  readonly _tag:
    | 'TransitionSuperseded'
    | 'TransitionAborted'
    | 'TransitionInvalid'
    | 'TransitionIgnored'
    | 'TransitionError';
  /** The error's `message`, which can contain a param value; absent when {@link GoOptions.redaction} drops messages. */
  readonly message?: string;
  /** The rejection's `RejectType`. */
  readonly rejectType: RouterRejection['type'];
  /** What {@link go} was asked for; `null` on an error it did not create. */
  readonly target: {
    /** The state name as passed, so a relative one stays relative. */
    readonly state: string;
    /** The params as passed, with every value {@link GoOptions.redaction} doesn't show as `'[redacted]'`; a shown value JSON can't hold is `'[unserializable]'`. */
    readonly params: RouterParams;
  } | null;
}

interface GoTarget {
  readonly to: RouterStateOrName;
  readonly params: RouterParams | undefined;
  readonly redaction: Partial<Redaction> | undefined;
}

// Beside the error, not on it, so the target never shows up as an enumerable field.
const targets = new WeakMap<object, GoTarget>();

const stateName = (state: RouterStateOrName): string =>
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a name or a declaration
  typeof state === 'string' ? state : (state.name ?? '');

function plainParams(params: RouterParams): RouterParams {
  return Object.fromEntries(
    Object.keys(params).map((id) => {
      try {
        return [id, JSON.parse(JSON.stringify(params[id]) ?? 'null')];
      } catch {
        return [id, '[unserializable]'];
      }
    }),
  );
}

interface SerializableError extends TransitionRejectionFields {
  readonly _tag: GoErrorJson['_tag'];
  readonly message: string;
}

function redactedJson(
  error: SerializableError,
  target: GoTarget | undefined,
  { params, messages }: Redaction,
): GoErrorJson {
  return {
    _tag: error._tag,
    ...(messages && { message: error.message }),
    rejectType: error.rejection.type,
    target: target
      ? {
          state: stateName(target.to),
          params: redactParams(plainParams(target.params ?? {}), params),
        }
      : null,
  };
}

function errorToJson(error: SerializableError): GoErrorJson {
  const target = targets.get(error);

  try {
    // Not `redactionOf`: it reads undefined `params` as the default, which would show the message.
    return redactedJson(error, target, {
      ...defaultRedaction(),
      ...target?.redaction,
    });
  } catch {
    // A redaction that throws or has no usable `params` must not fail a log line, nor show more.
    return redactedJson(error, target, { params: [], messages: false });
  }
}

interface TransitionRejectionFields {
  /** The underlying transition rejection. */
  readonly rejection: RouterRejection;
}

interface TransitionErrorFields extends TransitionRejectionFields {
  /** The underlying failure value (`rejection.detail`), when defined. */
  readonly cause?: unknown;
}

function rejectionMessage(
  rejection: RouterRejection,
  fallback: string,
): string {
  return rejectionMessageOf(rejection) || fallback;
}

function taggedTransitionError<Tag extends string>(
  tag: Tag,
): new (
  args: TransitionRejectionFields,
) => Cause.YieldableError & { readonly _tag: Tag } & TransitionRejectionFields {
  return class extends Data.TaggedError(tag)<
    TransitionRejectionFields & { readonly message: string }
  > {
    constructor(args: TransitionRejectionFields) {
      super({
        rejection: args.rejection,
        message: rejectionMessage(args.rejection, tag),
      });
    }
  };
}

const TransitionSupersededBase: new (args: {
  readonly rejection: RouterRejection;
}) => Cause.YieldableError & {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionSuperseded';
  /** The underlying transition rejection. */
  readonly rejection: RouterRejection;
} = taggedTransitionError('TransitionSuperseded');

/**
 * The transition was superseded by a newer transition (`RejectType.SUPERSEDED`).
 *
 * Also the failure of a {@link go} to the state and parameters the router was
 * already at, when another navigation moved the router before an asynchronous
 * hook let that `go` finish; `stateService.go` resolves there.
 *
 * Redirects do not produce this error: the router chains the redirected
 * transition onto the navigation promise, so a redirect settles with the
 * redirected transition's outcome (or {@link TransitionError} if creating the
 * redirect transition fails).
 */
export class TransitionSuperseded extends TransitionSupersededBase {
  /** The error as plain data, without the live transition. */
  override toJSON(): GoErrorJson {
    return errorToJson(this);
  }
}

const TransitionAbortedBase: new (args: {
  readonly rejection: RouterRejection;
}) => Cause.YieldableError & {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionAborted';
  /** The underlying transition rejection. */
  readonly rejection: RouterRejection;
} = taggedTransitionError('TransitionAborted');

/**
 * The transition was aborted by a hook returning `false`, by `transition.abort()`,
 * or by router disposal while it ran (`RejectType.ABORTED`). A {@link go} that
 * starts, or navigates again, on a disposed router fails with
 * {@link TransitionInvalid}.
 *
 * Also the failure of a `go` that followed an interrupted navigation, when
 * another navigation was requested before that one settled.
 */
export class TransitionAborted extends TransitionAbortedBase {
  /** The error as plain data, without the live transition. */
  override toJSON(): GoErrorJson {
    return errorToJson(this);
  }
}

const TransitionInvalidBase: new (args: {
  readonly rejection: RouterRejection;
}) => Cause.YieldableError & {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionInvalid';
  /** The underlying transition rejection. */
  readonly rejection: RouterRejection;
} = taggedTransitionError('TransitionInvalid');

/**
 * The target state does not exist or is abstract, a parameter value is not
 * valid for it, or an `onInvalid` handler redirected to an invalid target
 * (`RejectType.INVALID`).
 *
 * For an abstract target or an invalid parameter value the `stateService.go`
 * promise rejects with `RejectType.ERROR`; `rejection` is the
 * `RejectType.INVALID` one from `transition.error()`, and `message` its detail.
 * Each `transition.error()` call builds a new rejection, so its `$id` matches
 * nothing the router's `defaultErrorHandler` was given.
 *
 * A hook that redirects to an abstract state or to an invalid parameter value
 * fails with this error too; one that redirects to a missing state fails with
 * {@link TransitionError}.
 */
export class TransitionInvalid extends TransitionInvalidBase {
  /** The error as plain data, without the live transition. */
  override toJSON(): GoErrorJson {
    return errorToJson(this);
  }
}

const TransitionIgnoredBase: new (args: {
  readonly rejection: RouterRejection;
}) => Cause.YieldableError & {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionIgnored';
  /** The underlying transition rejection. */
  readonly rejection: RouterRejection;
} = taggedTransitionError('TransitionIgnored');

/**
 * The router rejected the transition as ignored (`RejectType.IGNORED`), for
 * example when `{ supercede: false }` is passed while another transition is in
 * flight.
 *
 * Navigating to the already-active state and parameters (`'SameAsCurrent'`) is
 * resolved by the router instead of rejected, so {@link go} succeeds
 * with the current snapshot, or fails with {@link TransitionSuperseded} if
 * another navigation moved the router meanwhile. Targeting the same state and
 * parameters as an already in-flight transition (`'SameAsPending'`) follows
 * that pending transition and any transition-hook redirects it triggers,
 * settling with the final outcome.
 */
export class TransitionIgnored extends TransitionIgnoredBase {
  /** The error as plain data, without the live transition. */
  override toJSON(): GoErrorJson {
    return errorToJson(this);
  }
}

const REDIRECT_NOT_CREATED_MESSAGE =
  'The transition redirected, but the router could not create the redirect transition';

const TransitionErrorBase: new (args: {
  readonly rejection: RouterRejection;
  readonly cause?: unknown;
}) => Cause.YieldableError & {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionError';
  /** The underlying transition rejection. */
  readonly rejection: RouterRejection;
  /** The underlying failure value (`rejection.detail`), when defined. */
  readonly cause?: unknown;
} = class extends Data.TaggedError('TransitionError')<
  TransitionErrorFields & { readonly message: string }
> {
  constructor(args: TransitionErrorFields) {
    const cause = 'cause' in args ? args.cause : args.rejection.detail;

    // A redirected SUPERSEDED rejection only lands here when the redirect was never created.
    const message =
      args.rejection.type === RejectType.SUPERSEDED
        ? REDIRECT_NOT_CREATED_MESSAGE
        : rejectionMessage(args.rejection, 'TransitionError');

    super(
      cause !== undefined
        ? { rejection: args.rejection, message, cause }
        : { rejection: args.rejection, message },
    );
  }
};

/**
 * A resolve, transition hook, or `onInvalid` handler threw or rejected,
 * creating a redirect transition failed (for example past the router's redirect
 * limit, or to a missing state), or the router rejected synchronously
 * (`RejectType.ERROR`). It is that one case, not a base class of the other
 * errors; {@link GoError} is their union.
 *
 * A missing or abstract target state and invalid parameter values fail as
 * {@link TransitionInvalid} instead. Non-rejection throws
 * and rejections are normalized into a synthetic {@link RouterRejection} with
 * `type: 6` (`RejectType.ERROR`) so every navigation failure lands in the error
 * channel with the same shape.
 *
 * `message` comes from `rejection.detail` when the detail is an `Error`
 * (`detail.message`) or a `string`, otherwise from `rejection.message`,
 * falling back to `'TransitionError'` when empty — never calling
 * `rejection.toString()`, so structured details such as an Effect `Cause` do
 * not flood the message. `cause` carries `rejection.detail` when defined (or
 * an explicit `cause` passed to the constructor).
 *
 * When {@link go} follows a transition it did not start and the router could
 * not create that transition's redirect (past the redirect limit, or an
 * unresolvable redirect target), `rejection` is the followed transition's
 * redirected `RejectType.SUPERSEDED` rejection, `message` says the redirect
 * could not be created, and `cause` is the redirect target.
 */
export class TransitionError extends TransitionErrorBase {
  /** The error as plain data; `cause` reaches it only through `message`. */
  override toJSON(): GoErrorJson {
    return errorToJson(this);
  }
}

/**
 * Discriminated union of tagged transition failures produced by {@link go}.
 *
 * Narrow individual outcomes with `Effect.catchTag`. Each error's `toJSON()`
 * returns a {@link GoErrorJson}, so it can be logged or sent as JSON.
 */
export type GoError =
  | TransitionSuperseded
  | TransitionAborted
  | TransitionInvalid
  | TransitionIgnored
  | TransitionError;

const ownedPromises = new WeakMap<GoTransition, GoTransitionPromise>();

// Transitions aborted because the `go` that started them was interrupted, not by a hook or the app.
const interrupted = new WeakSet<GoTransition>();

// The interrupted transition a restart, or a restart of that restart, goes back to.
const restartOf = new WeakMap<GoTransition, GoTransition>();

/** The transition a line of restarts began with: the same one for every follower of it. */
function originOf(transition: GoTransition): GoTransition {
  for (
    let current: GoTransition | null = transition;
    current !== null;
    current = current.redirectedFrom()
  ) {
    const origin = restartOf.get(current);

    if (origin) return origin;
  }

  return transition;
}

function findOwnedPromise(
  transition: GoTransition,
): GoTransitionPromise | undefined {
  for (
    let current: GoTransition | null = transition;
    current !== null;
    current = current.redirectedFrom()
  ) {
    const owned = ownedPromises.get(current);

    if (owned) return owned;
  }

  return undefined;
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Effect.tryPromise catch receives unknown
function toGoError(error: unknown): GoError {
  if (
    error instanceof TransitionAborted ||
    error instanceof TransitionSuperseded
  )
    return error;

  const rejection = normalizeRejection(error);

  switch (rejection.type) {
    case RejectType.SUPERSEDED:
      return rejection.redirected
        ? new TransitionError({ rejection })
        : new TransitionSuperseded({ rejection });
    case RejectType.ABORTED:
      return new TransitionAborted({ rejection });
    case RejectType.INVALID:
      return new TransitionInvalid({ rejection });
    case RejectType.IGNORED:
      return new TransitionIgnored({ rejection });
    case RejectType.ERROR:
    default:
      return new TransitionError({ rejection });
  }
}

/** What the router did with each transition while any {@link go} runs on it. */
interface Trail {
  /** The runs of `go` using it; the last one out removes its hooks. */
  runs: number;
  readonly deregisters: RouterDeregisterFn[];
  /** The transition a redirect created from the key. */
  readonly redirects: WeakMap<GoTransition, GoTransition>;
  /** The transition in flight that the router ignored the key for. */
  readonly repeats: WeakMap<GoTransition, GoTransition>;
  /** The route as the key succeeded, or as the router ignored it for being there already. */
  readonly snapshots: WeakMap<GoTransition, RouteSnapshot>;
  /** What the router ignored for being there already, although another navigation had moved it since. */
  readonly outrun: WeakSet<GoTransition>;
}

const trails = new WeakMap<GoRouter, Trail>();

// The router's ignore check has this priority on the service; of equals, the hooks on a transition run first.
const WITH_IGNORE = { priority: -9999 } as const;

// After every other `onCreate` hook, which can add hooks to the transition too.
const LAST = { priority: Number.MIN_SAFE_INTEGER } as const;

// Before every other `onBefore` hook, so none runs for a redirect that is to be aborted.
const FIRST = { priority: Number.MAX_SAFE_INTEGER } as const;

/** Aborts the redirect the router creates from an interrupted `transition` in the same task. */
function abortRedirectOf(router: GoRouter, transition: GoTransition): void {
  const deregister = router.transitionService.onCreate({}, (created) => {
    if (created.redirectedFrom() !== transition) return;

    interrupted.add(created);
    // Not here: core leaves the rejection of a transition aborted in `onCreate` unhandled.
    // SAFETY: both cores' transitions have `onBefore`, with a priority.
    (created as GoTransition & Pick<Prioritized, 'onBefore'>).onBefore(
      {},
      () => created.abort(),
      FIRST,
    );
  });

  void Promise.resolve().then(() => deregisterAll([deregister]));
}

function createTrail(router: GoRouter): Trail {
  const redirects: Trail['redirects'] = new WeakMap();
  const repeats: Trail['repeats'] = new WeakMap();
  const snapshots: Trail['snapshots'] = new WeakMap();
  const outrun: Trail['outrun'] = new WeakSet();
  // Transitions created in this microtask: their hooks so far all ran synchronously.
  const fresh = new WeakSet<GoTransition>();
  const watched = new WeakSet<GoTransition>();

  const watch = (transition: GoTransition): RouterDeregisterFn => {
    watched.add(transition);

    return transition.onSuccess({}, (settled) => {
      snapshots.set(transition, snapshotRoute(router, settled));
    });
  };

  const noteIgnore = (transition: GoTransition): void => {
    const reason = ignoredReason(transition);
    const pending = router.globals.transition;
    const route = snapshotRoute(router);

    if (reason === 'SameAsPending' && pending) {
      repeats.set(transition, pending);

      // It can have succeeded already: the router clears it a microtask later.
      if (route.transition === pending) snapshots.set(pending, route);
      else if (!watched.has(pending)) deregisters.push(watch(pending));
    } else if (reason === 'SameAsCurrent') {
      if (isThere(router, transition)) snapshots.set(transition, route);
      else outrun.add(transition);
    }
  };

  // SAFETY: both cores' transition services have `onCreate`, with a priority.
  const service = router.transitionService as typeof router.transitionService &
    Pick<Prioritized, 'onCreate'>;

  const deregisters: RouterDeregisterFn[] = [
    service.onCreate({}, (transition) => {
      const from = transition.redirectedFrom();

      if (from) redirects.set(from, transition);

      // Not in `deregisters`, which would keep every transition alive: the hook goes with its transition.
      watch(transition);
      fresh.add(transition);
      void Promise.resolve().then(() => fresh.delete(transition));
      // Attached before the router's own handler, which creates a redirect whether or not the transition was aborted.
      transition.promise.catch(() => {
        if (interrupted.has(transition)) abortRedirectOf(router, transition);
      });
    }),
    service.onCreate(
      {},
      (transition) => {
        // SAFETY: both cores' transitions have `onBefore`, with a priority.
        (transition as GoTransition & Pick<Prioritized, 'onBefore'>).onBefore(
          {},
          () => {
            if (fresh.has(transition)) noteIgnore(transition);
            // After an asynchronous hook each hook has its own microtask: this one is the last before the ignore check's.
            // If comparing throws, the router's own check throws the same next, and fails the transition with it.
            else
              void Promise.resolve()
                .then(() => noteIgnore(transition))
                .catch(() => {});
          },
          WITH_IGNORE,
        );
      },
      LAST,
    ),
  ];

  return { runs: 0, deregisters, redirects, repeats, snapshots, outrun };
}

function deregisterAll(deregisters: readonly RouterDeregisterFn[]): void {
  for (const deregister of deregisters) {
    // SAFETY: core types a deregistration function only as `Function`; it takes no arguments.
    (deregister as () => void)();
  }
}

function joinTrail(router: GoRouter): Trail {
  const trail = trails.get(router) ?? createTrail(router);
  trails.set(router, trail);
  trail.runs += 1;

  return trail;
}

function leaveTrail(router: GoRouter, trail: Trail): void {
  trail.runs -= 1;

  if (trail.runs > 0) return;

  trails.delete(router);
  deregisterAll(trail.deregisters);
}

/** The end of the line `next` leads along from `transition`. */
function endOf(
  transition: GoTransition,
  next: (transition: GoTransition) => GoTransition | undefined,
): GoTransition {
  let end = transition;

  for (let step = next(end); step; step = next(end)) end = step;

  return end;
}

/** The route `transition` led to, or its rejection: through redirects, and through the navigation the router ignored it for. */
async function outcomeOf(
  trail: Trail,
  transition: GoTransition,
): Promise<RouteSnapshot> {
  try {
    await transition.promise;
  } catch (error) {
    const rejection = normalizeRejection(error);

    if (rejection.type === RejectType.IGNORED) {
      const repeated = trail.repeats.get(transition);

      if (repeated) return outcomeOf(trail, repeated);

      const current = trail.snapshots.get(transition);

      if (current) return current;

      if (trail.outrun.has(transition))
        throw new TransitionSuperseded({
          rejection: createRejection(
            RejectType.SUPERSEDED,
            'Another navigation moved the router away from the target',
          ),
        });
    } else if (
      rejection.type === RejectType.SUPERSEDED &&
      rejection.redirected
    ) {
      const redirect = trail.redirects.get(transition);

      if (redirect) return outcomeOf(trail, redirect);

      // Surface the owner's redirect-creation failure when go() started the followed chain.
      await findOwnedPromise(transition);
    }

    throw error;
  }

  const snapshot = trail.snapshots.get(transition);

  // The router resolves a transition aborted after its last hook, but leaves the current state as it was.
  if (!snapshot)
    throw new TransitionAborted({
      rejection: createRejection(
        RejectType.ABORTED,
        'The transition was aborted as it succeeded',
      ),
    });

  return snapshot;
}

function runTrackedTransition(
  router: GoRouter,
  trail: Trail,
  promise: GoTransitionPromise,
  initial: GoTransition,
  signal: AbortSignal,
  restart: (interrupted: GoTransition) => Promise<RouteSnapshot>,
): Promise<RouteSnapshot> {
  let latest: GoTransition | undefined;
  let navigatedElsewhere = false;
  ownedPromises.set(initial, promise);

  /** The transition this run stands or falls with, as far as the router has got. */
  const followed = (): GoTransition =>
    endOf(
      initial,
      (from) => trail.redirects.get(from) ?? trail.repeats.get(from),
    );

  // A restart is on record once its `go` returns, so one whose own hook navigates doesn't pass yet.
  const isElsewhere = (transition: GoTransition | undefined): boolean =>
    transition !== undefined &&
    restartOf.get(transition) !== originOf(followed());

  const deregisters = [
    router.transitionService.onCreate({}, (created) => {
      if (created.redirectedFrom() || repeatsPending(created)) return;

      navigatedElsewhere ||= isElsewhere(latest);
      latest = created;
    }),
  ];

  const cleanup = (): void => {
    signal.removeEventListener('abort', onAbort);

    if (deregisters.length === 0) return;

    deregisterAll(deregisters.splice(0));
    leaveTrail(router, trail);
  };

  const onAbort = (): void => {
    cleanup();

    const own = endOf(initial, (from) => trail.redirects.get(from));
    interrupted.add(own);
    own.abort();
  };

  signal.addEventListener('abort', onAbort, { once: true });

  // A hook that interrupts a restarted `go` synchronously aborts before the listener is there.
  if (signal.aborted) onAbort();

  return promise
    .then(() => outcomeOf(trail, initial))
    .then(
      (snapshot) => {
        cleanup();

        return snapshot;
      },
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- promise rejection value is unknown
      (error: unknown) => {
        // Synchronously with the restart, so no navigation goes unseen in between.
        cleanup();

        const last = followed();

        if (
          interrupted.has(last) &&
          !signal.aborted &&
          !navigatedElsewhere &&
          !isElsewhere(latest)
        )
          return restart(last);

        const rejection = rejectionOf(error);

        // A value with a Cause is what an Effect hook failed with, never the router's own invalid-target error.
        const invalid =
          rejection && !causeOf(rejection.detail)
            ? invalidOf(last, rejection)
            : null;

        throw invalid ?? error;
      },
    );
}

/**
 * Navigate to a state as a lazy, interruptible `Effect`.
 *
 * Nothing starts until the Effect runs; each execution calls
 * `router.stateService.go(to, params, options)`. Works with both
 * `@uirouter/core` and `ui-router-runtime` routers without casts. On success
 * it yields the settled route snapshot, typed by {@link RouteTypes} when a
 * registry fills it in. Redirects settle with the redirected transition's
 * snapshot. When the router ignores the navigation because it is already at
 * the target state and parameters (`'SameAsCurrent'`), `go` succeeds
 * with the current settled snapshot. This includes a `go` that a hook redirects
 * back to the current state. If another navigation moves the router to another
 * state or other parameters while an asynchronous hook holds the `go`, it fails
 * with {@link TransitionSuperseded}. This deliberately differs from `stateService.go`, which resolves with the
 * state the router moved to. When the navigation matches an already
 * in-flight transition (`'SameAsPending'`), `go` follows that pending
 * transition and any transition-hook redirects it triggers — even if that
 * pending transition settles, redirects, or is superseded before the router
 * reports the ignore — settling with the final snapshot or failure without
 * aborting the followed transition or its redirects on interruption.
 * When the `go` that started a followed transition is interrupted, its
 * followers navigate again once the aborted transition settles; until then they
 * wait, however long the running hook takes. They share one new run of the
 * hooks, except that with an asynchronous `onBefore` hook each follower runs the
 * `onBefore` hooks itself, and the later hooks too if another follower's
 * navigation has settled by then. If another navigation was requested in the
 * meantime, even one a hook blocked, they fail with {@link TransitionAborted}
 * instead; one to a missing state creates no transition and doesn't count.
 * Several `go`s to one target that start while its asynchronous `onBefore` hooks
 * run each count as another navigation, so a follower among them can fail the
 * same way. When an `onStart` or `onEnter` hook redirected the interrupted `go`,
 * a follower that came through the redirect navigates to the first target again,
 * and one that called the redirect's target navigates there: one of them fails
 * with {@link TransitionSuperseded}, and the redirecting hook runs again.
 * `stateService.go` instead resolves at once with the state the router is
 * still in, so `go` can fail where it succeeds.
 *
 * Rejections map to a tagged {@link GoError} per `RejectType` carrying
 * the structural {@link RouterRejection}, with each error's `message` taken
 * from `rejection.detail` when it is an `Error` (`detail.message`) or a
 * `string`, otherwise from `rejection.message`, falling back to the tag name
 * when empty (never calling `rejection.toString()`). Non-rejection errors are
 * normalized to {@link TransitionError}, which also sets `cause` from
 * `rejection.detail` when defined. Interrupting the fiber calls `abort()` on the in-flight
 * transition this run started (including any transition-hook redirect it
 * triggered) without affecting a newer transition that superseded it; because
 * `Transition.abort()` only flags the transition, the router rejects it at the
 * transition's next hook boundary (so `pendingRef` and
 * `router.globals.transition` keep it until the running hook or resolve
 * settles). Redirects returned by `onInvalid` handlers are not aborted on
 * interruption (the fiber still exits immediately while the redirected
 * transition continues and writes its url), and their success snapshot is read
 * from the router when the redirect settles. When such a redirect's target is
 * already in flight, `go` succeeds at once with the state the router is still
 * in, even if that navigation then fails; core's `stateService.go` does the
 * same. A `go` cannot follow a navigation
 * to the same target that is still in its `onBefore` hooks, because the router
 * has nothing in flight yet: both run, and one can supersede the other. The router's `defaultErrorHandler` is left
 * untouched, so it still logs a superseded or errored navigation whose failure
 * you catch in Effect; `router.stateService.defaultErrorHandler(() => {})`
 * quiets it for the whole router.
 *
 * Each error's `toJSON()` hides the values of `params` unless
 * {@link GoOptions.redaction} shows them.
 *
 * @example
 * ```ts
 * import { Effect } from 'effect';
 * import { go, type GoRouter } from 'ui-router-effect';
 *
 * declare const router: GoRouter;
 *
 * const navigate = go(router, 'inbox.message', { id: '42' }).pipe(
 *   Effect.catchTag('TransitionSuperseded', () => Effect.void),
 *   Effect.catchTag('TransitionAborted', () => Effect.void),
 * );
 *
 * Effect.runFork(navigate);
 * ```
 */
export function go(
  router: GoRouter,
  to: RouterStateOrName,
  params?: RouterParams,
  options?: GoOptions,
): Effect.Effect<TypedRouteSnapshot, GoError>;
// Apart from the published signature, so the docs name the parameter `options`.
export function go(
  router: GoRouter,
  to: RouterStateOrName,
  params?: RouterParams,
  { redaction, ...options }: GoOptions = {},
): Effect.Effect<TypedRouteSnapshot, GoError> {
  return Effect.suspend(() => {
    // Effect 3's own signal never fires when a hook interrupts the fiber while `try` runs.
    const controller = new AbortController();

    const navigate = (replaced?: GoTransition): Promise<RouteSnapshot> => {
      // Before the navigation, which can be ignored as it is created.
      const trail = joinTrail(router);
      let promise: GoTransitionPromise;

      try {
        promise = router.stateService.go(to, params, options);
      } catch (error) {
        leaveTrail(router, trail);
        throw error;
      }

      const initial = promise.transition;

      if (!initial) {
        leaveTrail(router, trail);

        return promise.then(() => snapshotRoute(router));
      }

      if (replaced) restartOf.set(initial, originOf(replaced));

      return runTrackedTransition(
        router,
        trail,
        promise,
        initial,
        controller.signal,
        navigate,
      );
    };

    return Effect.tryPromise({
      try: () => navigate(),
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Effect.tryPromise catch receives unknown
      catch: (error: unknown) => {
        const failure = toGoError(error);
        targets.set(failure, { to, params, redaction });

        return failure;
      },
    }).pipe(Effect.onInterrupt(() => Effect.sync(() => controller.abort())));
  });
}
