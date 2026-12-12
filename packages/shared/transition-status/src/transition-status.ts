import * as RejectType from './transition-reject-type.ts';

/** Untyped parameter bag shared by `@uirouter/core` and `ui-router-runtime`. */
export interface TransitionStatusParams {
  // oxlint-disable-next-line typescript/no-explicit-any, anti-slop/no-unsafe-dictionary-type -- core and runtime both type RawParams values as any
  [key: string]: any;
}

/** Minimal state declaration surface shared by `@uirouter/core` and `ui-router-runtime`. */
export interface TransitionStatusState {
  readonly name?: string;
  readonly abstract?: boolean;
  readonly data?: unknown;
}

/** Minimal rejection surface shared by `@uirouter/core` and `ui-router-runtime`. */
export interface TransitionRejection {
  readonly $id: number;
  readonly type: 2 | 3 | 4 | 5 | 6;
  readonly message?: string;
  readonly detail?: unknown;
  readonly redirected?: boolean;
  toString(): string;
}

/** Minimal transition surface shared by `@uirouter/core` and `ui-router-runtime`. */
export interface StatusTransition {
  readonly $id: number;
  readonly promise: Promise<unknown>;
  readonly success?: boolean;
  from(): TransitionStatusState;
  to(): TransitionStatusState;
  params(pathname?: 'to' | 'from'): TransitionStatusParams;
  error(): TransitionRejection | undefined;
  abort(): void;
}

/** Hook deregistration handle returned by both `@uirouter/core` (`Function`) and `ui-router-runtime` (`() => void`). */
// oxlint-disable-next-line typescript/no-unsafe-function-type -- core types hook deregistration as Function
export type DeregisterFn = Function;

/** Minimal router surface accepted by {@link trackTransitionStatus}. */
export interface TransitionStatusRouter {
  readonly globals: {
    readonly transition?: StatusTransition | null;
  };
  readonly transitionService: {
    onStart(
      criteria: Record<string, never>,
      callback: (transition: StatusTransition) => void,
    ): DeregisterFn;
  };
}

/** Infers the concrete transition type a router's `globals.transition` holds. */
export type TransitionOf<R extends TransitionStatusRouter> = R extends {
  readonly globals: {
    readonly transition?: infer T;
  };
}
  ? [NonNullable<T>] extends [never]
    ? StatusTransition
    : NonNullable<T> extends StatusTransition
      ? NonNullable<T>
      : StatusTransition
  : StatusTransition;

/** Infers the concrete rejection type a transition's `error()` returns. */
export type RejectionOf<T extends StatusTransition> = [
  NonNullable<ReturnType<T['error']>>,
] extends [never]
  ? TransitionRejection
  : NonNullable<ReturnType<T['error']>> extends TransitionRejection
    ? NonNullable<ReturnType<T['error']>>
    : TransitionRejection;

/** The router's newest transition: in flight, or how it last failed. */
export interface TransitionStatus<
  TTransition extends StatusTransition = StatusTransition,
  TRejection extends TransitionRejection = TransitionRejection,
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
export function trackTransitionStatus(
  router: TransitionStatusRouter,
  set: (status: TransitionStatus) => void,
): () => void {
  let newest: StatusTransition | undefined;

  const start = (transition: StatusTransition): void => {
    newest = transition;
    set({ pending: transition, error: undefined });

    const settle = (): void => {
      if (newest !== transition) return;
      newest = undefined;
      const error = transition.error();
      const type: number | undefined = error?.type;

      set({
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
