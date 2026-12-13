import type {
  RouterDeregisterFn,
  RouterRejection,
  RouterTransition,
} from '@repo/router-types';
import type { Rejection, Transition } from '@uirouter/core';
import * as RejectType from './transition-reject-type.ts';

/** The router surface `trackTransitionStatus` reads; both cores' `UIRouter` satisfies it. */
export interface TransitionStatusRouter {
  /** The router's in-flight transition. */
  readonly globals: {
    readonly transition?: RouterTransition | null;
  };
  /** The router's transition service, to hook each transition's start. */
  readonly transitionService: {
    onStart(
      criteria: Record<string, never>,
      callback: (transition: RouterTransition) => void,
    ): RouterDeregisterFn;
  };
}

/** Infers the concrete transition type a router's `globals.transition` holds. */
export type TransitionOf<R extends TransitionStatusRouter> = R extends {
  readonly globals: {
    readonly transition?: infer T;
  };
}
  ? [NonNullable<T>] extends [never]
    ? RouterTransition
    : NonNullable<T> extends RouterTransition
      ? NonNullable<T>
      : RouterTransition
  : RouterTransition;

/** Infers the concrete rejection type a transition's `error()` returns. */
export type RejectionOf<T extends RouterTransition> = [
  NonNullable<ReturnType<T['error']>>,
] extends [never]
  ? RouterRejection
  : NonNullable<ReturnType<T['error']>> extends RouterRejection
    ? NonNullable<ReturnType<T['error']>>
    : RouterRejection;

/** The router's newest transition: in flight, or how it last failed. */
export interface TransitionStatus<
  TTransition extends RouterTransition = Transition,
  TRejection extends RouterRejection = Rejection,
> {
  /** The newest transition still in flight; `undefined` when none is. */
  readonly pending: TTransition | undefined;
  /**
   * The newest transition's `RejectType.ERROR` rejection; `undefined` while
   * one is in flight, after a success, and after any other rejection.
   */
  readonly error: TRejection | undefined;
}

/**
 * Mirrors the status of the router's newest transition into `set`, one
 * whole {@link TransitionStatus} per change: `{ pending: transition }` when
 * it starts, then `{ pending: undefined, error }` once it settles, however it
 * settles. `error` is the transition's `error()` only for a
 * `RejectType.ERROR` rejection; superseded, redirected, aborted and ignored
 * transitions leave it `undefined`. Invalid transitions are rejected before
 * `onStart`, so they never reach the tracker.
 *
 * `onStart` records each transition as the newest. Its promise settles the
 * status only while it is still the newest, so a superseded transition never
 * clears or fails its successor. `onFinish` would miss failures: it never
 * fires for a transition that errors or is aborted.
 *
 * A transition already running when this attaches is picked up too, so a
 * mirror created mid-navigation reads it as pending.
 *
 * @returns the `onStart` hook's deregistration function. A transition
 * already pending still settles when it does.
 */
export function trackTransitionStatus<R extends TransitionStatusRouter>(
  router: R,
  set: (
    status: TransitionStatus<TransitionOf<R>, RejectionOf<TransitionOf<R>>>,
  ) => void,
): () => void {
  // SAFETY: the router's own onStart and globals deliver its transitions, and their error() its rejections.
  const emit = set as (
    status: TransitionStatus<RouterTransition, RouterRejection>,
  ) => void;

  let newest: RouterTransition | undefined;

  const start = (transition: RouterTransition): void => {
    newest = transition;
    emit({ pending: transition, error: undefined });

    const settle = (): void => {
      if (newest !== transition) return;
      newest = undefined;
      const error = transition.error();
      const type: number | undefined = error?.type;

      emit({
        pending: undefined,
        error: type === RejectType.ERROR ? error : undefined,
      });
    };

    // Handled here, the rejection still reaches the transition's own callers and onError hooks.
    void transition.promise.then(settle, settle);
  };

  const running = router.globals.transition;

  if (running && running.success === undefined) {
    start(running);
  }

  // SAFETY: `onStart` returns its deregistration function, typed only as `Function` in core.
  return router.transitionService.onStart({}, start) as () => void;
}
