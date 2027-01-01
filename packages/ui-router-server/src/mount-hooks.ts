// The router surface a simulate mount's setup hooks reach: a structural subset of @uirouter/core's UIRouter, owned here so a lighter runtime can stand behind it.

import type { RouterParams, RouterStateDeclaration } from '@repo/router-types';

// Neither alias is exported: a consumer's declarations would print it as an import of our `dist`.
// Inferred, not `['data']`, which adds `undefined` and reorders unions in a consumer's declarations.
type StateData = RouterStateDeclaration extends { data?: infer D }
  ? D
  : unknown;

// An alias, so an undeclared type prints as `unknown`, not `unknown | undefined`.
// oxlint-disable-next-line typescript/no-redundant-type-constituents -- `unknown` only until an app declares it
type InheritedData = StateData | undefined;

/**
 * A state as a hook criterion sees it: core's `StateObject` narrowed to the
 * fields a simulate mount promises. `data` is inherited from the ancestors,
 * as core inherits it.
 */
export interface SimulateState {
  /** The state's name. */
  readonly name: string;
  /** The state's {@link index!RouteDeclaration.data | data}, merged over its ancestors': the type the app declares in `UIRouterAppTypes`, else `unknown`. */
  readonly data: InheritedData;
}

/** A state declaration as `transition.to()` and `from()` return it. */
export interface SimulateStateDeclaration {
  /** The state's name. */
  name?: string;
  /** The state's own {@link index!RouteDeclaration.data | data}: the type the app declares in `UIRouterAppTypes`, else `unknown`. */
  data?: StateData;
}

/** The transition options a simulate mount's hooks read and pass to `target`. */
export interface SimulateTransitionOptions {
  /** `false` keeps the url where it is; a hook that redirects this way to the `denied` state answers its status. */
  location?: boolean | 'replace';
  /** Free-form options, carried along as core carries them. */
  custom?: unknown;
}

/**
 * A redirect target a hook returns: what `stateService.target` builds. Build
 * it there; core ignores a look-alike object with the same methods.
 */
export interface SimulateTargetState {
  /** The target state's name. */
  name(): string;
  /** The target params. */
  params(): RouterParams;
}

/**
 * What a transition or state hook returns, as core's `HookResult`: a
 * {@link SimulateTargetState} to redirect, `false` to abort, or nothing,
 * maybe as a promise.
 */
export type SimulateHookResult =
  | boolean
  | void
  | SimulateTargetState
  | Promise<boolean | void | SimulateTargetState>;

/**
 * The hook signatures, as methods: method syntax keeps their parameters
 * bivariant, so a hook typed against core's `Transition` or `StateObject`
 * still registers.
 */
export interface SimulateHookSignatures {
  /** A state criterion's predicate. */
  match(state?: SimulateState, transition?: SimulateTransition): boolean;
  /** A transition hook. */
  hook(transition: SimulateTransition): SimulateHookResult;
  /** An onEnter, onRetain or onExit hook. */
  stateHook(
    transition: SimulateTransition,
    state: SimulateStateDeclaration,
  ): SimulateHookResult;
  /** An onInvalid callback: the target that names no state, and the state left. */
  invalidHook(
    to?: SimulateTargetState,
    from?: SimulateTargetState,
  ): SimulateHookResult;
  /** An onCreate hook; core's onCreate hooks return nothing. */
  createHook(transition: SimulateTransition): void;
}

/** A state criterion: a name or glob, a predicate, or a boolean. */
export type SimulateHookCriterion =
  | string
  | boolean
  | SimulateHookSignatures['match'];

// A type literal, so it meets the index signature of core's HookMatchCriteria.
/** Which transitions a hook runs for, as core's `HookMatchCriteria`. */
export type SimulateHookCriteria = {
  /** Matches the destination state. */
  to?: SimulateHookCriterion;
  /** Matches the state the transition leaves from. */
  from?: SimulateHookCriterion;
  /** Matches any state being entered. */
  entering?: SimulateHookCriterion;
  /** Matches any state being exited. */
  exiting?: SimulateHookCriterion;
  /** Matches any state being retained. */
  retained?: SimulateHookCriterion;
};

/** Hook registration options. */
export interface SimulateHookOptions {
  /** Higher priorities run first; the sample apps' auth guard registers at 10. */
  priority?: number;
}

/**
 * A transition hook's function, returning a {@link SimulateHookResult}, so an
 * async guard registers without a `void` wrapper.
 */
export type SimulateHookFn = SimulateHookSignatures['hook'];

/** An onEnter, onRetain or onExit hook's function. */
export type SimulateStateHookFn = SimulateHookSignatures['stateHook'];

/** An onCreate hook's function. */
export type SimulateCreateHookFn = SimulateHookSignatures['createHook'];

/** A transition, as a simulate mount's hooks see it. */
export interface SimulateTransition {
  /** The router running the transition. */
  readonly router: SimulateRouter;
  /** The destination state. */
  to(): SimulateStateDeclaration;
  /** The state the transition leaves from. */
  from(): SimulateStateDeclaration;
  /** The destination params, or another path's (`'from'`). */
  params(pathname?: string): RouterParams;
  /** The transition's options. */
  options(): SimulateTransitionOptions;
  /** The transition this one redirected from, or null. */
  redirectedFrom(): SimulateTransition | null;
}

/** The transition hook registry a simulate mount's `setup` registers on. */
export interface SimulateTransitionService {
  /** Runs as a transition is created, before any other hook. */
  onCreate(
    criteria: SimulateHookCriteria,
    callback: SimulateCreateHookFn,
    options?: SimulateHookOptions,
  ): void;
  /** Runs first, synchronously; a guard returns a redirect target here. */
  onBefore(
    criteria: SimulateHookCriteria,
    callback: SimulateHookFn,
    options?: SimulateHookOptions,
  ): void;
  /** Runs when the transition starts; data `redirectTo` runs in this phase. */
  onStart(
    criteria: SimulateHookCriteria,
    callback: SimulateHookFn,
    options?: SimulateHookOptions,
  ): void;
  /** Runs for each state exited. */
  onExit(
    criteria: SimulateHookCriteria,
    callback: SimulateStateHookFn,
    options?: SimulateHookOptions,
  ): void;
  /** Runs for each state retained. */
  onRetain(
    criteria: SimulateHookCriteria,
    callback: SimulateStateHookFn,
    options?: SimulateHookOptions,
  ): void;
  /** Runs for each state entered. */
  onEnter(
    criteria: SimulateHookCriteria,
    callback: SimulateStateHookFn,
    options?: SimulateHookOptions,
  ): void;
  /** Runs before the transition commits. */
  onFinish(
    criteria: SimulateHookCriteria,
    callback: SimulateHookFn,
    options?: SimulateHookOptions,
  ): void;
  /** Runs after the transition succeeds. */
  onSuccess(
    criteria: SimulateHookCriteria,
    callback: SimulateHookFn,
    options?: SimulateHookOptions,
  ): void;
  /** Runs after the transition fails, redirects included. */
  onError(
    criteria: SimulateHookCriteria,
    callback: SimulateHookFn,
    options?: SimulateHookOptions,
  ): void;
}

/** The state service surface a simulate mount's hooks reach. */
export interface SimulateStateService {
  /** A redirect target for a hook to return. */
  target(
    identifier: string,
    params?: RouterParams,
    options?: SimulateTransitionOptions,
  ): SimulateTargetState;
  /**
   * Adds a callback for a url rule's target that names no state; it may return
   * a target to go to instead. Missing only from a router
   * `createSimulateStrategy`'s factory builds on `ui-router-runtime` without
   * `onInvalidPlugin`.
   */
  onInvalid?(callback: SimulateHookSignatures['invalidHook']): void;
}

/**
 * The router a 'simulate' mount's {@link index!MountConfig.setup | setup}
 * receives: hook registration and redirect targets, and nothing else.
 * `@uirouter/core`'s `UIRouter` and `ui-router-runtime`'s both satisfy it.
 */
export interface SimulateRouter {
  /** Hook registration. */
  readonly transitionService: SimulateTransitionService;
  /** Redirect targets. */
  readonly stateService: SimulateStateService;
}
