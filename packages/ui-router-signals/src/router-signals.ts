import { Signal } from 'signal-polyfill';
import {
  snapshotRoute,
  type RouteSnapshot,
  type SnapshotRouter,
} from '@repo/route-snapshot';
import type {
  RouterDeregisterFn,
  RouterParams,
  RouterRejection,
  RouterStateDeclaration,
  RouterStateOrName,
  RouterTransition,
} from '@repo/router-types';
import {
  trackTransitionStatus,
  type RejectionOf,
  type TransitionOf,
  type TransitionStatus,
  type TransitionStatusRouter,
} from '@repo/transition-status';
import * as RejectType from '@repo/transition-status/transition-reject-type';

import type { TypedRouteSnapshot } from './route-types.js';

/** The router surface {@link RouterSignals} reads; both cores' `UIRouter` satisfies it. */
export interface RouterSignalsRouter
  extends SnapshotRouter, TransitionStatusRouter {
  /** The router's current state, params and transitions. */
  readonly globals: SnapshotRouter['globals'] &
    TransitionStatusRouter['globals'];
  /** The router's transition service, to hook each transition. */
  readonly transitionService: TransitionStatusRouter['transitionService'] & {
    /** Registers a hook that runs after each transition succeeds. */
    onSuccess(
      criteria: Record<string, never>,
      callback: (transition: RouterTransition) => void,
    ): RouterDeregisterFn;
  };
}

/** The failure of a transition that has settled, if it errored. */
function failureOf(
  transition: RouterTransition | undefined,
): RouterRejection | undefined {
  // Before it settles, `error()` can answer for an invalid target.
  const error = transition?.success === false ? transition.error() : undefined;

  return error?.type === RejectType.ERROR ? error : undefined;
}

const detached: RouteSnapshot = {
  current: undefined,
  params: {},
  transition: undefined,
  includes: () => false,
};

/**
 * A signal mirror of a router's current state.
 *
 * A single `transitionService.onSuccess` hook (registered by
 * {@link RouterSignals.attach | attach}) writes one `RouteSnapshot` per
 * successful transition into a `Signal.State`. The public fields are
 * read-only `Signal.Computed`s over it, so any signal consumer — a
 * `watchSelection` callback, a framework binding such as
 * lit-ui-router-signals, or a `@lit-labs/signals` `SignalWatcher` render —
 * tracks exactly the fields it reads. `onSuccess` is the only hook a later transition cannot supersede, so
 * every value is a settled route. An `onStart` hook feeds the two fields
 * about the newest transition, {@link RouterSignals.pending | pending} and
 * {@link RouterSignals.error | error}.
 *
 * Use the {@link RouterSignals.for | for} factory to get the signals for a
 * router: it memoizes one instance (and its transition hooks) per router.
 */
export class RouterSignals<
  TTransition extends RouterTransition = RouterTransition,
  TRejection extends RouterRejection = RouterRejection,
> {
  private readonly state = new Signal.State<RouteSnapshot>(detached);

  private readonly status = new Signal.State<TransitionStatus>({
    pending: undefined,
    error: undefined,
  });

  /**
   * The whole route as one value, replaced per transition. Typed by
   * {@link RouteTypes} when a registry fills it in.
   */
  readonly route: Signal.Computed<TypedRouteSnapshot> = new Signal.Computed(
    () => this.state.get(),
  );

  /** The current state declaration (`globals.current`). */
  readonly current: Signal.Computed<RouterStateDeclaration | undefined> =
    new Signal.Computed(() => this.state.get().current);

  /** The current parameter values (`globals.params`), replaced per transition. */
  readonly params: Signal.Computed<RouterParams> = new Signal.Computed(
    () => this.state.get().params,
  );

  /** The most recent successful transition. */
  readonly transition: Signal.Computed<TTransition | undefined> =
    new Signal.Computed(
      // SAFETY: hooks attached to this mirror's router deliver its transition instances.
      () => this.state.get().transition as TTransition | undefined,
    );

  /**
   * The newest transition still in flight; `undefined` when none is. A
   * superseded transition never clears its successor, and an error or abort
   * clears it like a success does. Not part of {@link RouterSignals.route | route}:
   * every snapshot is a settled route.
   */
  readonly pending: Signal.Computed<TTransition | undefined> =
    new Signal.Computed(
      // SAFETY: hooks attached to this mirror's router deliver its transition instances.
      () => this.status.get().pending as TTransition | undefined,
    );

  /**
   * The newest transition's failure, as a transition rejection: set only for a
   * `RejectType.ERROR` rejection, such as a throwing resolve, and cleared
   * when the next transition starts. Superseded, redirected, aborted and
   * ignored transitions leave it `undefined`, as does a success. A failure
   * changes `pending` and `error` together. Not part of
   * {@link RouterSignals.route | route}.
   */
  readonly error: Signal.Computed<TRejection | undefined> = new Signal.Computed(
    // SAFETY: hooks attached to this mirror's router deliver its rejection instances.
    () => this.status.get().error as TRejection | undefined,
  );

  private router?: RouterSignalsRouter = undefined;

  private deregister?: () => void = undefined;

  /** Counts attachments, so a transition from an earlier one can tell. */
  private attachment = 0;

  private static readonly instances = new WeakMap<
    RouterSignalsRouter,
    RouterSignals
  >();

  /**
   * The signals for the given router — one instance per router. The first
   * call attaches the transition hooks; the hooks (and the instance) live as
   * long as the router itself.
   */
  static for<R extends RouterSignalsRouter>(
    router: R,
  ): RouterSignals<TransitionOf<R>, RejectionOf<TransitionOf<R>>> {
    let signals = this.instances.get(router);

    if (!signals) {
      signals = new RouterSignals();
      signals.attach(router);
      this.instances.set(router, signals);
    }

    // SAFETY: one instance per router; hooks deliver that router's own transition and rejection objects.
    return signals as RouterSignals<
      TransitionOf<R>,
      RejectionOf<TransitionOf<R>>
    >;
  }

  /**
   * Starts mirroring the given router. Called by
   * {@link RouterSignals.for | for}; call directly only when managing the
   * instance yourself.
   *
   * Idempotent per router: attaching again to the router already being
   * mirrored returns the same deregistration function instead of
   * registering the hooks again. Calling that function detaches, after which
   * the instance can be attached again.
   *
   * @throws if already attached to a *different* router — one instance
   * mirrors one router; use {@link RouterSignals.for | for} to get that
   * router's own signals.
   * @returns the hooks' deregistration function.
   */
  attach(router: RouterSignalsRouter): () => void {
    if (this.deregister) {
      if (this.router === router) return this.deregister;
      throw new Error(
        'RouterSignals.attach: already attached to a different router. Use RouterSignals.for(router).',
      );
    }

    this.router = router;
    this.state.set(snapshotRoute(router));

    // SAFETY: `onSuccess` returns its deregistration function, typed only as `Function` in core.
    const deregister = router.transitionService.onSuccess({}, (transition) =>
      this.state.set(snapshotRoute(router, transition)),
    ) as () => void;

    const attachment = ++this.attachment;
    const held = Signal.subtle.untrack(() => this.status.get());
    // The transition an earlier attachment held pending no longer clears it, nor reports its failure.
    this.status.set({
      pending: undefined,
      error: failureOf(held.pending) ?? held.error,
    });

    const untrack = trackTransitionStatus(router, (status) => {
      if (attachment === this.attachment) this.status.set(status);
    });

    const detach = () => {
      // A second call must not clear a later attachment, whose hooks would run on.
      if (this.deregister !== detach) return;
      deregister();
      untrack();
      this.deregister = undefined;
      this.router = undefined;
    };

    this.deregister = detach;

    return detach;
  }

  /**
   * Tracked `StateService.includes`, evaluated against the current
   * {@link RouterSignals.route | route}: is the state (or glob pattern, e.g.
   * `'admin.**'`) included in the settled active state? Reading it inside a
   * computed or watcher subscribes to every transition.
   */
  includes(stateOrName: RouterStateOrName, params?: RouterParams): boolean {
    return this.state.get().includes(stateOrName, params);
  }
}
