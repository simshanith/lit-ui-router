/**
 * Core's `Transition` for the modular runtime (#2636): the tree changes from
 * one path to a target, the transition's own hooks, and `run()`, which takes
 * the BEFORE, RUN and then SUCCESS or ERROR hooks through the same promise
 * steps as core 6.1.2. Views and resolves stay out until Milestone 2.
 *
 * @internal
 * @module
 */

import {
  BEFORE,
  CREATE,
  ERROR,
  RUN,
  SUCCESS,
  TransitionHookRegistry,
} from './hook-registry.ts';
import type { HookMatchCriterion, PathTypeName } from './hook-registry.ts';
import { parametersOf } from './params.ts';
import {
  buildToPath,
  matching,
  paramValues,
  treeChanges as changesBetween,
} from './path.ts';
import type { Path, TreeChanges } from './path.ts';
import { defer, silenceUncaught, when } from './promise.ts';
import { Rejection, stringify } from './rejection.ts';
import type { StateDeclaration, StateObject } from './state-tree.ts';
import type {
  RawParams,
  TargetState,
  TransitionOptions,
} from './target-state.ts';
import {
  buildHooksForPhase,
  invokeHooks,
  runAllHooks,
} from './transition-hook.ts';
import type { UIRouter } from './router.ts';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

// ES2022 has no console.
declare const console: { warn(...data: unknown[]): void };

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

let starts = 0;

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
  // Start order, which an async BEFORE hook can make differ from `$id`'s creation order.
  #started = 0;

  /** Throws for an invalid target, and rethrows an `onCreate` hook's throw. */
  constructor(fromPath: Path, targetState: TargetState, router: UIRouter) {
    super(router.transitionService._types);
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

    if (DEV) {
      const { entering, exiting } = this.#treeChanges;
      const state = exiting[0]?.state;

      // Here, where the published plugin reads `sticky`: until then a compat location can still supply it.
      if (
        entering.length > 0 &&
        state &&
        // SAFETY: the plugin's own field, which only compat's types declare.
        (state.self as { sticky?: boolean }).sticky &&
        !('sticky' in state) &&
        !state._stickyWarned &&
        router.getPlugin('sticky-states')
      ) {
        state._stickyWarned = true;
        console.warn(
          `State '${state.name}' declares \`sticky\`, but nothing copies that to the StateObject the sticky-states plugin reads, so it has no effect. Install one of ui-router-runtime/compat's location plugins, or install viewsPlugin and add a state builder with stateRegistry.decorator() before you register the state`,
        );
      }
    }

    const created = invokeHooks(buildHooksForPhase(this, CREATE), () => null);

    // Core leaves this rejection unhandled when an onCreate hook aborts the transition or the router is disposed.
    if (created) void silenceUncaught(created);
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

  /** The param values along the `to` path (or another path), frozen. */
  params(pathname?: PathTypeName): Readonly<RawParams>;
  /** The same values as `T`, which the caller asserts; nothing checks it. */
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- core's overload
  params<T>(pathname?: PathTypeName): T;
  /** Restated last, so `ReturnType<params>` reads the param values. */
  params(pathname?: PathTypeName): Readonly<RawParams>;
  params(pathname: PathTypeName = 'to'): Readonly<RawParams> {
    return Object.freeze(paramValues(this.#treeChanges[pathname]));
  }

  /** The transition a redirect created this one from, else null. */
  redirectedFrom(): Transition | null {
    return this.#options.redirectedFrom ?? null;
  }

  /** The options as created, `custom` included; core's live object. */
  options(): TransitionRunOptions {
    return this.#options;
  }

  /** Every tree-change path. */
  treeChanges(): TreeChanges;
  /** One tree-change path. */
  treeChanges(pathname: keyof TreeChanges): Path;
  treeChanges(pathname?: keyof TreeChanges): TreeChanges | Path | undefined {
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
        throw new Error(
          DEV ? 'Too many consecutive Transition redirects (20+)' : 'UIR13',
        );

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

    const pendingChanges =
      !(pending?._aborted && this.router._goAfterAbort) &&
      pending?.treeChanges();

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
    const { globals } = this.router;

    // As core's: invokeHooks normalizes every hook failure to a Rejection.
    const transitionError = (reason: Rejection) => {
      this.success = false;
      this.#deferred.reject(reason);
      this.#error = reason;
      runAllHooks(buildHooksForPhase(this, ERROR));
    };

    const transitionSuccess = () => {
      const latest = globals.successfulTransitions.peekTail();

      // One that started later can succeed after this one's last hook checked it was current.
      if (latest && latest.#started > this.#started)
        transitionError(Rejection.superseded(latest));
      else {
        this.success = true;
        this.#deferred.resolve(this.to());
        runAllHooks(buildHooksForPhase(this, SUCCESS));
      }
    };

    // Built after BEFORE, so a BEFORE hook can add RUN hooks to this transition.
    const runTransition = () =>
      invokeHooks(buildHooksForPhase(this, RUN), () => when(undefined));

    const startTransition = () => {
      this.#started = ++starts;
      globals.lastStartedTransitionId = this.$id;
      globals.transition = this;
      globals.transitionHistory.enqueue(this);

      return when(undefined);
    };

    // SAFETY: invokeHooks always ends in startTransition's promise.
    (
      invokeHooks(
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
        DEV
          ? `Cannot transition to abstract state '${state.name}'`
          : `UIR14 ${state.name}`,
      );

    const values = this.params();

    const invalid = parametersOf(state).filter(
      (param) => !param.validates(values[param.id]),
    );

    if (invalid.length > 0)
      return Rejection.invalid(
        DEV
          ? `The following parameter values are not valid for state '${state.name}': ${invalid
              .map(({ id }) => `[${id}:${stringify(values[id])}]`)
              .join(', ')}`
          : `UIR15 ${state.name}`,
      );

    return this.success === false ? this.#error : undefined;
  }
}
