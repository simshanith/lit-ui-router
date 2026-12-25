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

/** Both refs for a router, fed by one `onStart` hook registered on first use. */
function refsFor(router: TransitionStatusRouter): TransitionRefs {
  const existing = transitionRefs.get(router);

  if (existing) return existing;

  const refs: TransitionRefs = {
    pending: Effect.runSync(
      SubscriptionRef.make<RouterTransition | undefined>(undefined),
    ),
    error: Effect.runSync(
      SubscriptionRef.make<RouterRejection | undefined>(undefined),
    ),
  };

  let error: RouterRejection | undefined;

  const setError = (next: RouterRejection | undefined): void => {
    if (next === error) return;
    error = next;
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
 * sets it. A transition that fails before it starts, as when an `onBefore`
 * hook throws or a parameter value is invalid, neither sets nor clears it. Kept out of `RouteSnapshot`. Typed by the router, like
 * {@link pendingRef}: core's `Rejection` for a core router.
 */
export function errorRef<R extends TransitionStatusRouter>(
  router: R,
): SubscriptionRef.SubscriptionRef<RejectionOf<TransitionOf<R>> | undefined> {
  // SAFETY: one ref per router, fed only by that router's own rejections.
  return refsFor(router).error as SubscriptionRef.SubscriptionRef<
    RejectionOf<TransitionOf<R>> | undefined
  >;
}
