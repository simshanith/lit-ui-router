import { Cause, Data, Effect } from 'effect';
import {
  RawParams,
  Rejection,
  RejectType,
  StateOrName,
  Transition,
  TransitionOptions,
  UIRouter,
} from '@uirouter/core';

import { type RouteSnapshot, snapshotRoute } from '@repo/route-snapshot';

import type { TypedRouteSnapshot } from './route-types.js';

/**
 * Fields carried by every tagged transition rejection error.
 */
export interface TransitionRejectionFields {
  /** The underlying `@uirouter/core` rejection. */
  readonly rejection: Rejection;

  /** The rejection's `detail` value (a thrown error, superseding transition, or reason string). */
  readonly detail: unknown;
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
        detail: args.detail,
        message: args.rejection.toString(),
      });
    }
  };
}

/**
 * The transition was superseded by a newer transition (`RejectType.SUPERSEDED`).
 *
 * Redirects do not produce this error: core chains the redirected transition
 * onto the navigation promise, so a redirect settles with the redirected
 * transition's outcome.
 */
export interface TransitionSuperseded
  extends Cause.YieldableError, TransitionRejectionFields {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionSuperseded';
}

/**
 * Constructor for {@link TransitionSuperseded}.
 */
export const TransitionSuperseded: new (
  args: TransitionRejectionFields,
) => TransitionSuperseded = /*#__PURE__*/ taggedTransitionError(
  'TransitionSuperseded',
);

/**
 * The transition was aborted by a hook returning `false`, by `transition.abort()`,
 * or by router disposal (`RejectType.ABORTED`).
 */
export interface TransitionAborted
  extends Cause.YieldableError, TransitionRejectionFields {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionAborted';
}

/**
 * Constructor for {@link TransitionAborted}.
 */
export const TransitionAborted: new (
  args: TransitionRejectionFields,
) => TransitionAborted =
  /*#__PURE__*/ taggedTransitionError('TransitionAborted');

/**
 * The target state does not exist, or an `onInvalid` handler redirected to an
 * invalid target (`RejectType.INVALID`).
 */
export interface TransitionInvalid
  extends Cause.YieldableError, TransitionRejectionFields {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionInvalid';
}

/**
 * Constructor for {@link TransitionInvalid}.
 */
export const TransitionInvalid: new (
  args: TransitionRejectionFields,
) => TransitionInvalid =
  /*#__PURE__*/ taggedTransitionError('TransitionInvalid');

/**
 * Core rejected the transition as ignored (`RejectType.IGNORED`), for example
 * when `{ supercede: false }` is passed while another transition is in flight.
 *
 * Navigating to the already-active state and parameters is resolved by core
 * instead of rejected, so {@link go} succeeds with the current snapshot in
 * that case.
 */
export interface TransitionIgnored
  extends Cause.YieldableError, TransitionRejectionFields {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionIgnored';
}

/**
 * Constructor for {@link TransitionIgnored}.
 */
export const TransitionIgnored: new (
  args: TransitionRejectionFields,
) => TransitionIgnored =
  /*#__PURE__*/ taggedTransitionError('TransitionIgnored');

/**
 * A resolve, transition hook, or `onInvalid` handler threw or rejected, or
 * core rejected synchronously (`RejectType.ERROR`).
 *
 * Non-`Rejection` throws and rejections are normalized via `Rejection.normalize`
 * so every navigation failure lands in the error channel with the same shape.
 */
export interface TransitionError
  extends Cause.YieldableError, TransitionRejectionFields {
  /** Discriminant tag for `Effect.catchTag`. */
  readonly _tag: 'TransitionError';
}

/**
 * Constructor for {@link TransitionError}.
 */
export const TransitionError: new (
  args: TransitionRejectionFields,
) => TransitionError = /*#__PURE__*/ taggedTransitionError('TransitionError');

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
  const detail: unknown = rejection.detail;

  switch (rejection.type) {
    case RejectType.SUPERSEDED:
      return new TransitionSuperseded({ rejection, detail });
    case RejectType.ABORTED:
      return new TransitionAborted({ rejection, detail });
    case RejectType.INVALID:
      return new TransitionInvalid({ rejection, detail });
    case RejectType.IGNORED:
      return new TransitionIgnored({ rejection, detail });
    case RejectType.ERROR:
    default:
      return new TransitionError({ rejection, detail });
  }
}

/**
 * Navigate to a state as a lazy, interruptible `Effect`.
 *
 * Nothing starts until the Effect runs; each execution calls
 * `router.stateService.go(to, params, options)`. On success it yields the
 * settled route snapshot, typed by {@link RouteTypes} when a registry fills
 * it in. Redirects settle with the redirected transition's snapshot, and
 * same-state/same-params navigations that core resolves as ignored succeed
 * with the current settled snapshot.
 *
 * Rejections map to a tagged {@link NavigationError} per core `RejectType`,
 * with non-`Rejection` errors normalized to {@link TransitionError}.
 * Interrupting the fiber aborts the in-flight transition this run started
 * (including any redirect it triggered) without affecting a newer transition
 * that superseded it. Core's `defaultErrorHandler` is left untouched.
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
      // SAFETY: `TransitionPromise` types `transition` as always present, but
      // core omits it when `go` rejects before creating a transition (invalid
      // target or `{ supercede: false }` while another transition runs).
      const initial = promise.transition as Transition | undefined;

      if (!initial) {
        return promise.then(() => snapshotRoute(router));
      }

      let active: Transition = initial;
      let settledSnapshot: RouteSnapshot | undefined;

      const track = (transition: Transition): void => {
        active = transition;
        transition.onSuccess({}, (settled) => {
          settledSnapshot = snapshotRoute(router, settled);
        });
      };

      track(initial);

      // SAFETY: `onCreate` returns its deregistration function, typed only as `Function`.
      const deregisterCreate = router.transitionService.onCreate(
        {},
        (created) => {
          if (created.redirectedFrom() === active) {
            track(created);
          }
        },
      ) as () => void;

      const cleanup = (): void => {
        signal.removeEventListener('abort', onAbort);
        deregisterCreate();
      };

      const onAbort = (): void => {
        cleanup();
        active.abort();
      };

      signal.addEventListener('abort', onAbort, { once: true });

      return promise
        .finally(cleanup)
        .then(() => settledSnapshot ?? snapshotRoute(router));
    },
    catch: toNavigationError,
  });
}
