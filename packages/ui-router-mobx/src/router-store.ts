import { makeAutoObservable } from 'mobx';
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
  type TransitionStatusRouter,
} from '@repo/transition-status';
import * as RejectType from '@repo/transition-status/transition-reject-type';

import type {
  TypedStoreName,
  TypedStoreNarrowing,
  TypedStoreState,
  TypedStoreTarget,
} from './route-types.js';

/** The router surface {@link RouterStore} reads; both cores' `UIRouter` satisfies it. */
export interface RouterStoreRouter extends TransitionStatusRouter {
  /** The router's current state, params and transitions. */
  readonly globals: {
    /** The current state declaration. */
    readonly current: RouterStateDeclaration | undefined;
    /** The current param values. */
    readonly params: RouterParams;
    /** The transition in flight, if any. */
    readonly transition?: RouterTransition | null | undefined;
    /** The router's recent successful transitions. */
    readonly successfulTransitions: {
      /** The newest successful transition. */
      peekTail(): RouterTransition | undefined;
    };
  };
  /** The router's transition service, to hook each transition. */
  readonly transitionService: {
    /** Registers a hook that runs as each transition starts. */
    onStart(
      criteria: Record<string, never>,
      callback: (transition: RouterTransition) => void,
    ): RouterDeregisterFn;
    /** Registers a hook that runs after each transition succeeds. */
    onSuccess(
      criteria: Record<string, never>,
      callback: (transition: RouterTransition) => void,
    ): RouterDeregisterFn;
  };
  /** The router's state service, for `includes`. */
  readonly stateService: {
    /** Whether the state, with these params, is active. */
    includes(
      stateOrName: RouterStateOrName,
      params?: RouterParams,
    ): boolean | undefined;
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

/**
 * An observable mirror of a router's current state.
 *
 * A single `transitionService.onSuccess` hook (registered by
 * {@link RouterStore.attach | attach}) pushes the current state, params, and
 * transition into MobX observables. Any MobX `reaction`, `autorun` or
 * `computed` that reads the store re-runs when the values it reads change,
 * with no per-consumer transition hooks. An `onStart` hook feeds the two
 * fields about the newest transition, {@link RouterStore.pending | pending}
 * and {@link RouterStore.error | error}.
 *
 * Use the {@link RouterStore.for | for} factory to get the store for a
 * router: it memoizes one store (and its transition hooks) per router
 * instance.
 */
export class RouterStore<
  TTransition extends RouterTransition = RouterTransition,
  TRejection extends RouterRejection = RouterRejection,
> {
  /** The current state declaration (`globals.current`). */
  current?: TypedStoreState['current'] = undefined;

  /** The current parameter values (`globals.params`), replaced per transition. */
  params: TypedStoreState['params'] = {};

  /** The most recent successful transition. */
  transition?: TTransition | undefined = undefined;

  /**
   * The newest transition still in flight; `undefined` when none is. A
   * superseded transition never clears its successor, and an error or abort
   * clears it like a success does.
   */
  pending?: TTransition | undefined = undefined;

  /**
   * The newest transition's failure, as a transition rejection: set only for a
   * `RejectType.ERROR` rejection, such as a throwing resolve, and cleared
   * when the next transition starts. Superseded, redirected, aborted and
   * ignored transitions leave it `undefined`, as does a success. One action
   * writes it with {@link RouterStore.pending | pending}, so a failure
   * changes both together.
   */
  error?: TRejection | undefined = undefined;

  private router?: RouterStoreRouter | undefined = undefined;

  private deregister?: (() => void) | undefined = undefined;

  /** Counts attachments, so a transition from an earlier one can tell. */
  private attachment = 0;

  private static readonly stores = new WeakMap<
    RouterStoreRouter,
    RouterStore
  >();

  /**
   * The observable store for the given router — one per router instance.
   * The first call attaches the store's transition hooks; the hooks (and
   * the store) live as long as the router itself.
   */
  static for<R extends RouterStoreRouter>(
    router: R,
  ): RouterStore<TransitionOf<R>, RejectionOf<TransitionOf<R>>> {
    let store = this.stores.get(router);

    if (!store) {
      store = new RouterStore();
      store.attach(router);
      this.stores.set(router, store);
    }

    // SAFETY: one store per router instance; hooks deliver that router's own transition and rejection objects.
    return store as RouterStore<TransitionOf<R>, RejectionOf<TransitionOf<R>>>;
  }

  constructor() {
    makeAutoObservable<
      RouterStore<TTransition, TRejection>,
      'router' | 'deregister' | 'attachment'
    >(
      this,
      {
        router: false,
        deregister: false,
        attachment: false,
        // Not an action: reads inside actions are untracked, and this must
        // be trackable from observer renders.
        includes: false,
      },
      // deep:false gives every observable field reference semantics; it is the
      // only spelling both mobx majors accept (6's `observable.ref` annotation
      // became 7's `observableRef` export). Store-wide, so a future field that
      // wants deep observability needs an explicit annotation here.
      { autoBind: true, deep: false },
    );
  }

  /**
   * Starts mirroring the given router. Called by
   * {@link RouterStore.for | for}; call directly only when managing the
   * store instance yourself.
   *
   * Idempotent per router: attaching again to the router already being
   * mirrored returns the same deregistration function instead of
   * registering the hooks again. Calling that function detaches the store,
   * after which it can be attached again.
   *
   * @throws if the store is already attached to a *different* router — one
   * store mirrors one router; use {@link RouterStore.for | for} to get that
   * router's own store.
   * @returns the hooks' deregistration function.
   */
  attach(router: RouterStoreRouter): () => void {
    if (this.deregister) {
      if (this.router === router) return this.deregister;
      throw new Error(
        'RouterStore.attach: already attached to a different router. Use RouterStore.for(router).',
      );
    }

    this.router = router;
    this.update();

    // SAFETY: `onSuccess` returns its deregistration function, typed only as `Function` in core.
    const deregister = router.transitionService.onSuccess(
      {},
      this.update,
    ) as () => void;

    const attachment = ++this.attachment;
    // The transition an earlier attachment held pending no longer clears it, nor reports its failure.
    this.setStatus({
      pending: undefined,
      error: failureOf(this.pending) ?? this.error,
    });

    const untrack = trackTransitionStatus(router, (status) => {
      if (attachment === this.attachment) this.setStatus(status);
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

  private setStatus({
    pending,
    error,
  }: {
    readonly pending: RouterTransition | undefined;
    readonly error: RouterRejection | undefined;
  }) {
    // SAFETY: hooks attached to this store's router deliver its transition and rejection instances.
    this.pending = pending as TTransition | undefined;
    // SAFETY: as above.
    this.error = error as TRejection | undefined;
  }

  private update(transition?: RouterTransition) {
    const globals = this.router?.globals;
    this.current = globals?.current;
    this.params = { ...globals?.params };
    // SAFETY: hooks attached to this store's router deliver its transition instances.
    this.transition = (transition ??
      globals?.successfulTransitions.peekTail()) as TTransition | undefined;
  }

  /**
   * Observable version of `StateService.includes`: is the state (or glob
   * pattern, e.g. `'admin.**'`) included in the current active state? A
   * state name `RouteTypes` registers narrows `current` and `params`.
   */
  includes<N extends TypedStoreName>(
    state: N,
    params?: RouterParams,
  ): this is TypedStoreNarrowing<N>;
  includes(stateOrName: TypedStoreTarget, params?: RouterParams): boolean;
  includes(stateOrName: RouterStateOrName, params?: RouterParams): boolean {
    // oxlint-disable-next-line typescript/no-meaningless-void-operator -- MobX tracks this read in observer renders
    void this.current;
    // oxlint-disable-next-line typescript/no-meaningless-void-operator -- MobX tracks this read in observer renders
    void this.params;

    return this.router?.stateService.includes(stateOrName, params) ?? false;
  }
}
