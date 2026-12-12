import { makeAutoObservable } from 'mobx';
import {
  trackTransitionStatus,
  type DeregisterFn,
  type RejectionOf,
  type StatusTransition,
  type TransitionOf,
  type TransitionRejection,
  type TransitionStatus,
  type TransitionStatusParams,
  type TransitionStatusRouter,
  type TransitionStatusState,
} from '@repo/transition-status';

import type {
  RouterStateOrName,
  TypedStoreName,
  TypedStoreNarrowing,
  TypedStoreState,
  TypedStoreTarget,
} from './route-types.js';

/** Minimal router surface accepted by {@link RouterStore}. */
export interface RouterStoreRouter extends TransitionStatusRouter {
  readonly globals: {
    readonly current: TransitionStatusState | undefined;
    readonly params: TransitionStatusParams;
    readonly transition?: StatusTransition | null;
    readonly successfulTransitions: {
      peekTail(): StatusTransition | undefined;
    };
  };
  readonly transitionService: {
    onStart(
      criteria: Record<string, never>,
      callback: (transition: StatusTransition) => void,
    ): DeregisterFn;
    onSuccess(
      criteria: Record<string, never>,
      callback: (transition: StatusTransition) => void,
    ): DeregisterFn;
  };
  readonly stateService: {
    includes(
      stateOrName: RouterStateOrName,
      params?: TransitionStatusParams,
    ): boolean | undefined;
  };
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
  TTransition extends StatusTransition = StatusTransition,
  TRejection extends TransitionRejection = TransitionRejection,
> {
  /** The current state declaration (`globals.current`). */
  current?: TypedStoreState['current'] = undefined;

  /** The current parameter values (`globals.params`), replaced per transition. */
  params: TypedStoreState['params'] = {};

  /** The most recent successful transition. */
  transition?: TTransition = undefined;

  /**
   * The newest transition still in flight; `undefined` when none is. A
   * superseded transition never clears its successor, and an error or abort
   * clears it like a success does.
   */
  pending?: TTransition = undefined;

  /**
   * The newest transition's failure, as a transition rejection: set only for a
   * `RejectType.ERROR` rejection, such as a throwing resolve, and cleared
   * when the next transition starts. Superseded, redirected, aborted and
   * ignored transitions leave it `undefined`, as does a success. One action
   * writes it with {@link RouterStore.pending | pending}, so a failure
   * changes both together.
   */
  error?: TRejection = undefined;

  private router?: RouterStoreRouter = undefined;

  private deregister?: () => void = undefined;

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
      'router' | 'deregister'
    >(
      this,
      {
        router: false,
        deregister: false,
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

    const untrack = trackTransitionStatus(router, this.setStatus);

    this.deregister = () => {
      deregister();
      untrack();
      this.deregister = undefined;
      this.router = undefined;
    };

    return this.deregister;
  }

  private setStatus({ pending, error }: TransitionStatus) {
    // SAFETY: hooks attached to this store's router deliver its transition and rejection instances.
    this.pending = pending as TTransition | undefined;
    // SAFETY: as above.
    this.error = error as TRejection | undefined;
  }

  private update(transition?: StatusTransition) {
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
    params?: TransitionStatusParams,
  ): this is TypedStoreNarrowing<N>;
  includes(
    stateOrName: TypedStoreTarget,
    params?: TransitionStatusParams,
  ): boolean;
  includes(
    stateOrName: RouterStateOrName,
    params?: TransitionStatusParams,
  ): boolean {
    // oxlint-disable-next-line typescript/no-meaningless-void-operator -- MobX tracks this read in observer renders
    void this.current;
    // oxlint-disable-next-line typescript/no-meaningless-void-operator -- MobX tracks this read in observer renders
    void this.params;

    return this.router?.stateService.includes(stateOrName, params) ?? false;
  }
}
