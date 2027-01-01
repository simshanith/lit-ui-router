import { Effect, SubscriptionRef } from 'effect';

import type { RouterRejection, RouterTransition } from '@repo/router-types';
import {
  trackTransitionStatus,
  type RejectionOf,
  type TransitionOf,
  type TransitionStatusRouter,
} from '@repo/transition-status';

interface TransitionRefs {
  readonly pending: SubscriptionRef.SubscriptionRef<
    RouterTransition | undefined
  >;
  readonly error: SubscriptionRef.SubscriptionRef<RouterRejection | undefined>;
}

const transitionRefs = new WeakMap<TransitionStatusRouter, TransitionRefs>();

// `RejectType.ERROR`, the same number on both cores.
const ERROR = 6;

/** How the newest transition failed before the refs attached: both cores record the last one to start. */
function lastFailure(
  router: TransitionStatusRouter,
): RouterRejection | undefined {
  // SAFETY: core marks `globals.transitionHistory` `@internal`; the type test and late-error-ref.spec.ts pin it on both cores.
  const { transitionHistory } =
    router.globals as TransitionStatusRouter['globals'] & {
      readonly transitionHistory?: {
        peekTail(): RouterTransition | undefined;
      };
    };

  const error = transitionHistory?.peekTail()?.error();
  const type: number | undefined = error?.type;

  return type === ERROR ? error : undefined;
}

/** Both refs for a router, fed by one `onStart` hook registered on first use. */
function refsFor(router: TransitionStatusRouter): TransitionRefs {
  const existing = transitionRefs.get(router);

  if (existing) return existing;

  const refs: TransitionRefs = {
    pending: Effect.runSync(
      SubscriptionRef.make<RouterTransition | undefined>(undefined),
    ),
    error: Effect.runSync(
      SubscriptionRef.make<RouterRejection | undefined>(lastFailure(router)),
    ),
  };

  const setError = (next: RouterRejection | undefined): void => {
    // Read from the ref, which `clearError` also writes.
    if (next === Effect.runSync(SubscriptionRef.get(refs.error))) return;
    Effect.runSync(SubscriptionRef.set(refs.error, next));
  };

  transitionRefs.set(router, refs);
  // `pending` is set before `error` clears, and `error` before `pending` clears, so no read between the two looks idle.
  trackTransitionStatus(router, (status) => {
    if (status.pending) {
      Effect.runSync(SubscriptionRef.set(refs.pending, status.pending));
      setError(status.error);
    } else {
      setError(status.error);
      Effect.runSync(SubscriptionRef.set(refs.pending, undefined));
    }
  });

  return refs;
}

/**
 * The pending-transition ref for a router — one per router instance,
 * attached lazily.
 *
 * It holds the newest transition still in flight, and `undefined` when none
 * is. The first caller of this or {@link errorRef} creates both refs and
 * registers the single `onStart` hook that feeds them; the transition's
 * promise clears it when that transition settles, whether it succeeds,
 * errors or is aborted, unless a newer one has started. A transition already
 * running on first use counts as pending; one whose `onBefore` hooks are still
 * running does not, as in `globals.transition`. Kept out of `RouteSnapshot`, whose
 * every value is a settled route. Typed by the router: `@uirouter/core`'s
 * `Transition` for a core router, the runtime's for a runtime router.
 */
export function pendingRef<R extends TransitionStatusRouter>(
  router: R,
): SubscriptionRef.SubscriptionRef<TransitionOf<R> | undefined> {
  // SAFETY: one ref per router, fed only by that router's own transitions.
  return refsFor(router).pending as SubscriptionRef.SubscriptionRef<
    TransitionOf<R> | undefined
  >;
}

/**
 * The failed-transition ref for a router — one per router instance,
 * attached lazily, sharing {@link pendingRef}'s `onStart` hook.
 *
 * It holds the newest transition's failure as a transition rejection, and
 * `undefined` otherwise. Only a `RejectType.ERROR` rejection, such as a
 * resolve that throws, sets it; superseded, redirected, aborted and ignored
 * transitions leave it `undefined`, as does a success. The next transition
 * clears it as it starts, and a superseded transition that fails late never
 * sets it. One that failed before the first use is read from the router, so
 * when the ref is created does not matter. A transition that fails before it
 * starts, as when an `onBefore` hook throws or a parameter value is invalid,
 * neither sets nor clears it. Kept out of `RouteSnapshot`. Typed by the router, like
 * {@link pendingRef}: core's `Rejection` for a core router. {@link clearError}
 * clears it without a transition.
 */
export function errorRef<R extends TransitionStatusRouter>(
  router: R,
): SubscriptionRef.SubscriptionRef<RejectionOf<TransitionOf<R>> | undefined> {
  // SAFETY: one ref per router, fed only by that router's own rejections.
  return refsFor(router).error as SubscriptionRef.SubscriptionRef<
    RejectionOf<TransitionOf<R>> | undefined
  >;
}

/**
 * Clear {@link errorRef} without a navigation, to dismiss an error the user
 * has seen.
 *
 * Going to the state already open starts no transition, so it leaves an
 * earlier error in the ref. Run this beside such a navigation, or from a
 * dismiss button. It changes the ref alone: nothing in the router, and not
 * the error of a transition that fails later. With no error to clear, it does
 * nothing.
 *
 * @example
 * ```ts
 * import { Effect } from 'effect';
 * import type { UIRouter } from '@uirouter/core';
 * import { clearError, go } from 'ui-router-effect';
 *
 * declare const router: UIRouter;
 *
 * // A click on the open star's link starts no transition, and still clears the error.
 * export const openStar = (starId: string) =>
 *   clearError(router).pipe(
 *     Effect.andThen(go(router, 'stars.star', { starId })),
 *   );
 * ```
 */
export function clearError(
  router: TransitionStatusRouter,
): Effect.Effect<void> {
  return Effect.suspend(() => {
    const { error } = refsFor(router);

    // A `SubscriptionRef` publishes every set, so an empty one is left alone.
    return Effect.flatMap(SubscriptionRef.get(error), (current) =>
      current ? SubscriptionRef.set(error, undefined) : Effect.void,
    );
  });
}
