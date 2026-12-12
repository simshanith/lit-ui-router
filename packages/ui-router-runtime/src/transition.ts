/**
 * Core's `Transition` for the modular runtime (#2636): the tree changes from
 * one path to a target, the transition's own hooks, and `run()`, which takes
 * the BEFORE, RUN and then SUCCESS or ERROR hooks through the same promise
 * steps as core 6.1.2. Views and resolves stay out until Milestone 2.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- a transition's error is core's untyped (`any`) value */

import {
  matchState,
  TransitionHookPhase,
  TransitionHookRegistry,
} from './hook-registry.ts';
import type { HookMatchCriterion, PathTypeName } from './hook-registry.ts';
import { Param, parametersOf } from './params.ts';
import {
  buildToPath,
  matching,
  paramValues,
  treeChanges as changesBetween,
} from './path.ts';
import type { Path, PathNode, TreeChanges } from './path.ts';
import { defer, silenceUncaught, when } from './promise.ts';
import { Rejection, stringify } from './rejection.ts';
import type { StateDeclaration, StateObject } from './state-tree.ts';
import type {
  RawParams,
  TargetState,
  TransitionOptions,
} from './target-state.ts';
import { buildHooksForPhase, TransitionHook } from './transition-hook.ts';
import type { UIRouter } from './router.ts';
import type { ViewConfig } from './view-service.ts';

/** A transition's options, with core's `current` and `redirectedFrom` typed. */
export interface TransitionRunOptions extends Omit<
  TransitionOptions,
  'current' | 'redirectedFrom'
> {
  /** The transition in flight; a superseded hook rejects with it as detail. */
  current?: () => Transition | null | undefined;
  redirectedFrom?: Transition;
}

/** A state hook's criteria object, as `Transition.is` takes it. */
export interface TransitionCompare {
  to?: HookMatchCriterion;
  from?: HookMatchCriterion;
}

const MAX_REDIRECTS = 20;

const { CREATE, BEFORE, RUN, SUCCESS, ERROR } = TransitionHookPhase;

const selves = (path: Path) => path.map(({ state }) => state.self);

/** One transition from a path to a target state: core's `Transition`. */
export class Transition extends TransitionHookRegistry<Transition> {
  /** A unique id for the transition. */
  readonly $id: number;
  /** The router that created the transition. */
  readonly router: UIRouter;
  /** Settles with the target's declaration, or rejects with why the transition failed. */
  readonly promise: Promise<StateDeclaration>;
  /** Set once the transition settles: true on success. */
  success: boolean | undefined;
  /** @internal Set by `abort()`; the next hook rejects ABORTED. */
  _aborted = false;
  readonly #deferred = defer<StateDeclaration>();
  readonly #targetState: TargetState;
  readonly #options: TransitionRunOptions;
  readonly #treeChanges: TreeChanges;
  #error: Rejection | undefined;

  /** Throws for an invalid target, and rethrows an `onCreate` hook's throw. */
  constructor(fromPath: Path, targetState: TargetState, router: UIRouter) {
    super();
    this.promise = this.#deferred.promise;
    this.router = router;
    this.#targetState = targetState;

    if (!targetState.valid()) throw new Error(targetState.error());

    this.#options = {
      current: () => this,
      // SAFETY: a target's options carry the transition fields core reads back.
      ...(targetState.options() as TransitionRunOptions),
    };
    this.$id = router.transitionService._transitionCount++;
    const toPath = buildToPath(fromPath, targetState);

    this.#treeChanges = changesBetween(
      fromPath,
      toPath,
      this.#options.reloadState,
    );

    const created = TransitionHook.invokeHooks(
      buildHooksForPhase(this, CREATE),
      () => null,
    );

    // Core leaves this rejection unhandled when an onCreate hook aborts the transition or the router is disposed.
    if (created) void silenceUncaught(created);

    router.viewService?._apply(this);
  }

  /** Whether this is the transition in flight. */
  isActive = (): boolean => this.router.globals.transition === this;

  /** The state the transition leaves. */
  $from(): StateObject {
    return this.#treeChanges.from.at(-1)!.state;
  }

  /** The state the transition enters. */
  $to(): StateObject {
    return this.#treeChanges.to.at(-1)!.state;
  }

  /** The declaration of the state the transition leaves. */
  from(): StateDeclaration {
    return this.$from().self;
  }

  /** The declaration of the state the transition enters. */
  to(): StateDeclaration {
    return this.$to().self;
  }

  /** The target the transition was created for. */
  targetState(): TargetState {
    return this.#targetState;
  }

  /** Whether the transition goes to and from states matching the criteria, or another transition's. */
  is(compare: Transition | TransitionCompare): boolean {
    if (compare instanceof Transition)
      return this.is({ to: compare.$to().name, from: compare.$from().name });

    return !(
      (compare.to && !matchState(this.$to(), compare.to, this)) ||
      (compare.from && !matchState(this.$from(), compare.from, this))
    );
  }

  /** The param values along the `to` path (or another path), frozen. */
  params(pathname: PathTypeName = 'to'): Readonly<RawParams> {
    return Object.freeze(paramValues(this.#treeChanges[pathname]));
  }

  /** The `to` values of the params whose values change. */
  paramsChanged(): RawParams {
    const fromParams = this.params('from');
    const toParams = this.params('to');

    const schema = [
      ...new Set(
        [...this.#treeChanges.to, ...this.#treeChanges.from].flatMap(
          (node) => node.paramSchema,
        ),
      ),
    ];

    return Object.fromEntries(
      Param.changed(schema, fromParams, toParams).map(({ id }) => [
        id,
        toParams[id],
      ]),
    );
  }

  /** The transition a redirect created this one from, else null. */
  redirectedFrom(): Transition | null {
    return this.#options.redirectedFrom ?? null;
  }

  /** The first transition of this one's redirect chain. */
  originalTransition(): Transition {
    return this.redirectedFrom()?.originalTransition() ?? this;
  }

  /** The options as created, `custom` included; core's live object. */
  options(): TransitionRunOptions {
    return this.#options;
  }

  /** The declarations of the states being entered. */
  entering(): StateDeclaration[] {
    return selves(this.#treeChanges.entering);
  }

  /** Deepest first. */
  exiting(): StateDeclaration[] {
    return selves(this.#treeChanges.exiting).reverse();
  }

  /** The declarations of the states being retained. */
  retained(): StateDeclaration[] {
    return selves(this.#treeChanges.retained);
  }

  /** The view configs along `pathname` (default `'entering'`), optionally filtered to one state. */
  views(
    pathname: PathTypeName = 'entering',
    state?: StateObject,
  ): ViewConfig[] {
    return this.#treeChanges[pathname].flatMap((node) =>
      !state || node.state === state ? (node.views ?? []) : [],
    );
  }

  /** Every tree-change path. */
  treeChanges(): TreeChanges;
  /** One tree-change path. */
  treeChanges(pathname: keyof TreeChanges): Path;
  treeChanges(pathname?: keyof TreeChanges): TreeChanges | Path {
    return pathname ? this.#treeChanges[pathname] : this.#treeChanges;
  }

  /**
   * A new transition from this one's `from` path to the target, recording
   * this one as `redirectedFrom`. Throws past 20 consecutive redirects.
   */
  redirect(targetState: TargetState): Transition {
    let redirects = 1;

    for (
      let trans = this.redirectedFrom();
      trans !== null;
      trans = trans.redirectedFrom()
    )
      if (++redirects > MAX_REDIRECTS)
        throw new Error(`Too many consecutive Transition redirects (20+)`);

    const redirectOptions: TransitionRunOptions = {
      redirectedFrom: this,
      source: 'redirect',
    };

    // A url-synced original replaces its history entry, unless the target opts out.
    if (
      this.#options.source === 'url' &&
      targetState.options().location !== false
    )
      redirectOptions.location = 'replace';

    const options = {
      ...this.#options,
      ...targetState.options(),
      ...redirectOptions,
    };

    return this.router.transitionService.create(
      this.#treeChanges.from,
      // SAFETY: the options carry this transition; TargetState keeps them opaque.
      targetState.withOptions(options, true),
    );
  }

  /** Whether only dynamic params change, so no state enters or exits. */
  dynamic(): boolean {
    const { exiting, entering, to, from } = this.#treeChanges;

    return (
      !this.#options.reload &&
      exiting.length === 0 &&
      entering.length === 0 &&
      to.some((node: PathNode, index) =>
        Param.changed(
          node.paramSchema,
          node.paramValues,
          from[index].paramValues,
        ).some((param) => param.dynamic),
      )
    );
  }

  /** Whether the transition goes where the pending or current one already does. */
  ignored(): boolean {
    return Boolean(this._ignoredReason());
  }

  /** @internal Core's reason for `ignored()`. */
  _ignoredReason(): 'SameAsPending' | 'SameAsCurrent' | undefined {
    const pending = this.router.globals.transition;
    const { reloadState } = this.#options;

    const same = (pathA: Path, pathB: Path) => {
      const matched = matching(pathA, pathB);

      return (
        pathA.length === pathB.length &&
        matched.length === pathA.length &&
        (!reloadState ||
          matched.every((node) => !node.state.includes[reloadState.name]))
      );
    };

    const changes = this.#treeChanges;
    const pendingChanges = pending?.treeChanges();

    if (
      pendingChanges &&
      same(pendingChanges.to, changes.to) &&
      same(pendingChanges.exiting, changes.exiting)
    )
      return 'SameAsPending';

    if (
      changes.exiting.length === 0 &&
      changes.entering.length === 0 &&
      same(changes.from, changes.to)
    )
      return 'SameAsCurrent';

    return undefined;
  }

  /**
   * Runs the transition and returns `promise`: BEFORE hooks, then it becomes
   * `globals.transition`, then RUN hooks, then SUCCESS or ERROR hooks.
   */
  run(): Promise<StateDeclaration> {
    const transitionSuccess = () => {
      this.success = true;
      this.#deferred.resolve(this.to());
      TransitionHook.runAllHooks(buildHooksForPhase(this, SUCCESS));
    };

    // As core's: invokeHooks normalizes every hook failure to a Rejection.
    const transitionError = (reason: Rejection) => {
      this.success = false;
      this.#deferred.reject(reason);
      this.#error = reason;
      TransitionHook.runAllHooks(buildHooksForPhase(this, ERROR));
    };

    // Built after BEFORE, so a BEFORE hook can add RUN hooks to this transition.
    const runTransition = () =>
      TransitionHook.invokeHooks(buildHooksForPhase(this, RUN), () =>
        when(undefined),
      );

    const startTransition = () => {
      const { globals } = this.router;
      globals.lastStartedTransitionId = this.$id;
      globals.transition = this;
      globals.transitionHistory.enqueue(this);

      return when(undefined);
    };

    // SAFETY: invokeHooks always ends in startTransition's promise.
    (
      TransitionHook.invokeHooks(
        buildHooksForPhase(this, BEFORE),
        startTransition,
      ) as Promise<void>
    )
      .then(runTransition)
      .then(transitionSuccess, transitionError);

    return this.promise;
  }

  /** Whether the target is valid, or the transition already settled. */
  valid(): boolean {
    return !this.error() || this.success !== undefined;
  }

  /** Aborts the transition before its next hook, unless it already settled. */
  abort(): void {
    if (this.success === undefined) this._aborted = true;
  }

  /** Why the transition is invalid or failed, else undefined. */
  error(): Rejection | undefined {
    const state = this.$to();

    if (state.self.abstract)
      return Rejection.invalid(
        `Cannot transition to abstract state '${state.name}'`,
      );

    const values = this.params();

    const invalid = parametersOf(state).filter(
      (param) => !param.validates(values[param.id]),
    );

    if (invalid.length > 0) {
      const described = invalid
        .map(({ id }) => `[${id}:${stringify(values[id])}]`)
        .join(', ');

      return Rejection.invalid(
        `The following parameter values are not valid for state '${state.name}': ${described}`,
      );
    }

    return this.success === false ? this.#error : undefined;
  }

  toString(): string {
    const withoutEmptyHash = (params: RawParams) => {
      if (params['#'] != null) return params;
      const { '#': _hash, ...rest } = params;

      return rest;
    };

    const fromParams = stringify(
      withoutEmptyHash(paramValues(this.#treeChanges.from)),
    );

    const toParams = stringify(withoutEmptyHash(this.params()));
    const toValid = this.valid() ? '' : '(X) ';

    return `Transition#${this.$id}( '${this.$from().name}'${fromParams} -> ${toValid}'${this.$to().name}'${toParams} )`;
  }
}
