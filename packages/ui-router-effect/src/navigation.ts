import { Cause, Data, Effect } from 'effect';
import {
  RawParams,
  Rejection,
  RejectType,
  StateOrName,
  Transition,
  TransitionOptions,
  TransitionPromise,
  UIRouter,
} from '@uirouter/core';

import { type RouteSnapshot, snapshotRoute } from '@repo/route-snapshot';

import type { TypedRouteSnapshot } from './route-types.js';

interface TransitionRejectionFields {
  /** The underlying `@uirouter/core` rejection. */
  readonly rejection: Rejection;
}

function safeRejectionMessage(rejection: Rejection): string {
  try {
    return rejection.toString();
  } catch {
    return rejection.message;
  }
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
        message: safeRejectionMessage(args.rejection),
      });
    }
  };
}

const TransitionSupersededBase: new (args: {
  readonly rejection: Rejection;
}) => Cause.YieldableError & {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionSuperseded';
  /** The underlying `@uirouter/core` rejection. */
  readonly rejection: Rejection;
} = taggedTransitionError('TransitionSuperseded');

/**
 * The transition was superseded by a newer transition (`RejectType.SUPERSEDED`).
 *
 * Redirects do not produce this error: core chains the redirected transition
 * onto the navigation promise, so a redirect settles with the redirected
 * transition's outcome.
 */
export class TransitionSuperseded extends TransitionSupersededBase {}

const TransitionAbortedBase: new (args: {
  readonly rejection: Rejection;
}) => Cause.YieldableError & {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionAborted';
  /** The underlying `@uirouter/core` rejection. */
  readonly rejection: Rejection;
} = taggedTransitionError('TransitionAborted');

/**
 * The transition was aborted by a hook returning `false`, by `transition.abort()`,
 * or by router disposal (`RejectType.ABORTED`).
 */
export class TransitionAborted extends TransitionAbortedBase {}

const TransitionInvalidBase: new (args: {
  readonly rejection: Rejection;
}) => Cause.YieldableError & {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionInvalid';
  /** The underlying `@uirouter/core` rejection. */
  readonly rejection: Rejection;
} = taggedTransitionError('TransitionInvalid');

/**
 * The target state does not exist, or an `onInvalid` handler redirected to an
 * invalid target (`RejectType.INVALID`).
 */
export class TransitionInvalid extends TransitionInvalidBase {}

const TransitionIgnoredBase: new (args: {
  readonly rejection: Rejection;
}) => Cause.YieldableError & {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionIgnored';
  /** The underlying `@uirouter/core` rejection. */
  readonly rejection: Rejection;
} = taggedTransitionError('TransitionIgnored');

/**
 * Core rejected the transition as ignored (`RejectType.IGNORED`), for example
 * when `{ supercede: false }` is passed while another transition is in flight.
 *
 * Navigating to the already-active state and parameters (`'SameAsCurrent'`) is
 * resolved by core instead of rejected, so {@link go} succeeds immediately with
 * the current snapshot. Targeting the same state and parameters as an already
 * in-flight transition (`'SameAsPending'`) follows that pending transition and
 * settles with its outcome.
 */
export class TransitionIgnored extends TransitionIgnoredBase {}

const TransitionErrorBase: new (args: {
  readonly rejection: Rejection;
}) => Cause.YieldableError & {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionError';
  /** The underlying `@uirouter/core` rejection. */
  readonly rejection: Rejection;
} = taggedTransitionError('TransitionError');

/**
 * A resolve, transition hook, or `onInvalid` handler threw or rejected, or
 * core rejected synchronously (`RejectType.ERROR`).
 *
 * Invalid parameter values also fail as `TransitionError` (core rejects with a
 * plain error string via `silentRejection(ref.error())` or throws from its
 * `invalidTransition` hook), whereas a missing target state fails as
 * {@link TransitionInvalid}. Non-`Rejection` throws and rejections are
 * normalized via `Rejection.normalize` so every navigation failure lands in
 * the error channel with the same shape.
 */
export class TransitionError extends TransitionErrorBase {}

/**
 * Discriminated union of tagged transition failures produced by {@link go}.
 *
 * Narrow individual outcomes with `Effect.catchTag`.
 */
export type NavigationError =
  | TransitionSuperseded
  | TransitionAborted
  | TransitionInvalid
  | TransitionIgnored
  | TransitionError;

function toNavigationError(cause: unknown): NavigationError {
  const rejection = Rejection.normalize(cause);

  switch (rejection.type) {
    case RejectType.SUPERSEDED:
      return new TransitionSuperseded({ rejection });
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

function runTrackedTransition(
  router: UIRouter,
  promise: TransitionPromise,
  initial: Transition,
  signal: AbortSignal,
): Promise<RouteSnapshot> {
  let active = initial;
  let owned = true;
  let settledSnapshot: RouteSnapshot | undefined;
  let sameAsPending: Transition | undefined;
  let redirectedTo: Transition | undefined;

  const trackSuccess = (transition: Transition): void => {
    transition.onSuccess({}, (settled) => {
      settledSnapshot = snapshotRoute(router, settled);
    });
  };

  const trackOwned = (transition: Transition): void => {
    active = transition;
    trackSuccess(transition);
    transition.onError({}, () => {
      const pending = router.globals.transition;

      if (
        pending &&
        pending !== transition &&
        transition.error()?.type === RejectType.IGNORED &&
        transition._ignoredReason() === 'SameAsPending'
      ) {
        owned = false;
        sameAsPending = pending;
        active = pending;
        trackSuccess(pending);
      }
    });
  };

  trackOwned(initial);

  // SAFETY: `onCreate` returns its deregistration function, typed only as `Function`.
  const deregisterCreate = router.transitionService.onCreate({}, (created) => {
    if (created.redirectedFrom() === active) {
      if (owned) {
        trackOwned(created);
      } else {
        active = created;
        redirectedTo = created;
        trackSuccess(created);
      }
    }
  }) as () => void;

  const cleanup = (): void => {
    signal.removeEventListener('abort', onAbort);
    deregisterCreate();
  };

  const onAbort = (): void => {
    cleanup();

    if (owned) {
      active.abort();
    }
  };

  signal.addEventListener('abort', onAbort, { once: true });

  const awaitFollowed = async (target: Transition): Promise<void> => {
    try {
      await target.promise;
    } catch (error) {
      const rejection = Rejection.normalize(error);

      if (
        rejection.type === RejectType.SUPERSEDED &&
        rejection.redirected &&
        redirectedTo
      ) {
        const next = redirectedTo;
        redirectedTo = undefined;

        await awaitFollowed(next);

        return;
      }

      throw error;
    }
  };

  return promise
    .then(() => (sameAsPending ? awaitFollowed(sameAsPending) : undefined))
    .then(() => settledSnapshot ?? snapshotRoute(router))
    .finally(cleanup);
}

/**
 * Navigate to a state as a lazy, interruptible `Effect`.
 *
 * Nothing starts until the Effect runs; each execution calls
 * `router.stateService.go(to, params, options)`. On success it yields the
 * settled route snapshot, typed by {@link RouteTypes} when a registry fills
 * it in. Redirects settle with the redirected transition's snapshot. When core
 * ignores the navigation because the router is already at the target state and
 * parameters (`'SameAsCurrent'`), `go` succeeds immediately with the current
 * settled snapshot; when it matches an already in-flight transition
 * (`'SameAsPending'`), `go` follows that pending transition and settles with
 * its snapshot or failure without aborting it on interruption. If that
 * pending transition is replaced before core reports the ignore, `go`
 * succeeds with the current snapshot.
 *
 * Rejections map to a tagged {@link NavigationError} per core `RejectType`,
 * with non-`Rejection` errors normalized to {@link TransitionError}.
 * Interrupting the fiber calls `abort()` on the in-flight transition this run
 * started (including any transition-hook redirect it triggered) without
 * affecting a newer transition that superseded it; because `Transition.abort()`
 * only flags the transition, core rejects it at the transition's next hook
 * boundary (so `pendingRef` and `router.globals.transition` keep it until the
 * running hook or resolve settles). Redirects returned by `onInvalid` handlers
 * are not aborted on interruption (the fiber still exits immediately while the
 * redirected transition continues), and their success snapshot is read from
 * the router when the redirect settles. Core's `defaultErrorHandler` is left
 * untouched.
 *
 * @example
 * ```ts
 * import { Effect } from 'effect';
 * import type { UIRouter } from '@uirouter/core';
 * import { go } from 'ui-router-effect';
 *
 * declare const router: UIRouter;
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
  router: UIRouter,
  to: StateOrName,
  params?: RawParams,
  options?: TransitionOptions,
): Effect.Effect<TypedRouteSnapshot, NavigationError> {
  return Effect.tryPromise({
    try: (signal) => {
      const promise = router.stateService.go(to, params, options);
      // SAFETY: core omits `transition` on early rejections (invalid target, `supercede: false`).
      const initial = promise.transition as Transition | undefined;

      if (!initial) {
        return promise.then(() => snapshotRoute(router));
      }

      return runTrackedTransition(router, promise, initial, signal);
    },
    catch: toNavigationError,
  });
}
