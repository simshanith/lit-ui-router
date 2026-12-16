import type {
  RouterDeregisterFn,
  RouterParams,
  RouterStateDeclaration,
  RouterStateObject,
  RouterStateOrName,
  RouterTransition,
} from '@repo/router-types';

/** A pre-built transition target: the members core's and the runtime's `TargetState` share. */
export interface RouterTargetState {
  /** The name of the state this target points to. */
  name(): string;
  /** The state identifier this target was created with. */
  identifier(): RouterStateOrName;
  /** The target parameter values. */
  params(): RouterParams;
  /** Whether the target state is registered. */
  exists(): boolean;
  /** Whether the target state and params are valid. */
  valid(): boolean;
}

/** Options passed when creating a redirect target: the fields core's and the runtime's `TransitionOptions` share. */
export interface RouterTransitionOptions {
  /** Whether to update the URL (`'replace'` replaces the history entry). */
  location?: boolean | 'replace';
  /** The state a relative target name resolves against. */
  relative?: RouterStateOrName;
  /** Whether to inherit parameter values from the current state. */
  inherit?: boolean;
  /** Kept for compatibility with `@uirouter/core`. */
  notify?: boolean;
  /** Reloads every state (`true`) or the named state and its descendants. */
  reload?: boolean | RouterStateOrName;
  /** Custom user data attached to the transition. */
  custom?: unknown;
  /** Whether the transition may supersede one in flight. */
  supercede?: boolean;
}

/** Registration options for transition hooks: the fields core's and the runtime's `HookRegOptions` share. */
export interface RouterHookRegOptions {
  /** Higher runs first among hooks on the same state; defaults to `0`. */
  priority?: number;
  /** Value bound as `this` when invoking the hook. */
  bind?: unknown;
  /** Deregisters the hook after this many invocations. */
  invokeLimit?: number;
}

/** Predicate matching a state in {@link RouterHookMatchCriteria}. */
export type RouterHookMatchStateFn<
  TTransition extends RouterTransition = HookTransition,
> = (state?: RouterStateObject, transition?: TTransition) => boolean;

/** A single path criterion: glob string, boolean, or state predicate. */
export type RouterHookMatchCriterion<
  TTransition extends RouterTransition = HookTransition,
> = string | boolean | RouterHookMatchStateFn<TTransition>;

/** Criteria selecting which transitions a hook runs for. */
export type RouterHookMatchCriteria<
  TTransition extends RouterTransition = HookTransition,
> = {
  /** Matches the transition's destination state. */
  to?: RouterHookMatchCriterion<TTransition>;
  /** Matches the transition's source state. */
  from?: RouterHookMatchCriterion<TTransition>;
  /** Matches each state being exited. */
  exiting?: RouterHookMatchCriterion<TTransition>;
  /** Matches each state being retained. */
  retained?: RouterHookMatchCriterion<TTransition>;
  /** Matches each state being entered. */
  entering?: RouterHookMatchCriterion<TTransition>;
};

/** Return value accepted by both cores' lifecycle transition hooks. */
export type RouterHookResult = boolean | void | Promise<boolean | void>;

/** When a resolvable is fetched: as its state is entered (`'LAZY'`), or as the transition starts (`'EAGER'`). */
export type RouterPolicyWhen = 'LAZY' | 'EAGER';

/** Custom async policy function: receives the resolve value and returns a promise the transition awaits. */
// oxlint-disable-next-line typescript/no-explicit-any -- core's CustomAsyncPolicy takes and returns untyped resolve values
export type RouterCustomAsyncPolicy = (data: any) => Promise<any>;

/** Whether the transition waits for a resolvable's promise (`'WAIT'`), passes it through (`'NOWAIT'`), or runs a custom policy. */
export type RouterPolicyAsync = 'WAIT' | 'NOWAIT' | RouterCustomAsyncPolicy;

/** Resolve policy controlling when and how a resolve runs: core's `ResolvePolicy`. */
export interface RouterResolvePolicy {
  /** `'LAZY'` (default) fetches on state entry; `'EAGER'` fetches as the transition starts. */
  readonly when?: RouterPolicyWhen;
  /** `'WAIT'` (default) awaits and unwraps the promise; `'NOWAIT'` passes the promise through. */
  readonly async?: RouterPolicyAsync;
}

/** Structural shape of a resolve context passed to `Resolvable.get`. */
export interface RouterResolveContext {
  /** Returns the effective policy for `resolvable`. */
  getPolicy(resolvable: RouterResolvable): {
    /** The effective async policy (`'WAIT'`, `'NOWAIT'`, or a custom function). */
    readonly async?: unknown;
  };
}

/** Structural shape of a core `Resolvable` attached to a transition's path node. */
export interface RouterResolvable {
  /** The dependency injection token for the resolve. */
  readonly token: unknown;
  /** Fetches or returns the promise for this resolvable's value. */
  get(
    resolveContext: RouterResolveContext,
    trans?: HookTransition,
    // oxlint-disable-next-line anti-slop/no-unknown-returns -- resolve values are untyped across both cores
  ): Promise<unknown>;
}

/** Plain resolvable descriptor accepted by `transition.addResolvable`. */
export interface RouterResolvableLiteral {
  /** The dependency injection token for the resolve. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's ResolvableLiteral tokens are untyped
  token: any;
  /** Function producing the resolve's value or promise. */
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- core types ResolvableLiteral.resolveFn as Function
  resolveFn: Function;
  /** Optional resolve policy overriding state and global defaults. */
  policy?: RouterResolvePolicy;
  /** Dependency tokens resolved before invoking `resolveFn`. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's ResolvableLiteral deps are untyped tokens
  deps?: any[];
}

/** Structural shape of a resolve injector: core's `UIInjector`. */
export interface RouterInjector {
  /** Synchronously gets a resolved value by token. */
  // oxlint-disable-next-line typescript/no-explicit-any, typescript/no-unnecessary-type-parameters -- core's UIInjector.get takes an untyped token and uses a caller-chosen cast
  get<T = any>(token: any): T;
  /** Asynchronously gets a resolved value by token. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's UIInjector.getAsync takes an untyped token and uses a caller-chosen cast
  getAsync<T = any>(token: any): Promise<T>;
  /** Gets a value from the native injector by token. */
  // oxlint-disable-next-line typescript/no-explicit-any, typescript/no-unnecessary-type-parameters -- core's UIInjector.getNative takes an untyped token and uses a caller-chosen cast
  getNative<T = any>(token: any): T;
}

/** One node on a transition's tree-change path. */
export interface RouterPathNode {
  /** The node's registered state. */
  readonly state: {
    /** The state's name. */
    readonly name: string;
  };
  /** The node's resolvables, when the core has a resolve subsystem. */
  readonly resolvables?: readonly RouterResolvable[];
}

/** The transition surface Effect hooks read; both cores' `Transition` satisfies it. */
export interface HookTransition extends RouterTransition {
  /** Whether `abort()` has been called on this transition. */
  readonly _aborted?: boolean;
  /** Whether this transition is the router's currently active transition. */
  isActive(): boolean;
  /** The transition this one was redirected from, or `null`. */
  redirectedFrom(): HookTransition | null;
  /** The router that created this transition. */
  readonly router: {
    /** The router's state service, to construct redirect targets. */
    readonly stateService: {
      /** Creates a target state for redirecting a transition. */
      target(
        identifier: RouterStateOrName,
        params?: RouterParams,
        options?: RouterTransitionOptions,
      ): RouterTargetState;
    };
  };
  /** One tree-change path of nodes along this transition. */
  treeChanges(pathname: 'to' | 'exiting'): readonly RouterPathNode[];
}

/**
 * The router surface Effect transition hooks require; both `@uirouter/core`'s
 * `UIRouter` and `ui-router-runtime`'s headless `UIRouter` satisfy it.
 */
export interface HookRouter {
  /** The router's unique sequence id. */
  readonly $id: number;
  /** Whether the router has been disposed. */
  readonly _disposed: boolean;
  /** The router's in-flight transition, used to infer the concrete transition type. */
  readonly globals: {
    /** The currently running transition, if any. */
    readonly transition?: HookTransition | null;
  };
  /** Registers an object whose `dispose()` runs when the router is disposed. */
  disposable(disposable: { dispose(): void }): void;
  /** The router's state service, to construct redirect targets. */
  readonly stateService: {
    /** Creates a target state for redirecting a transition. */
    target(
      identifier: RouterStateOrName,
      params?: RouterParams,
      options?: RouterTransitionOptions,
    ): RouterTargetState;
  };
  /** The router's transition service, to register lifecycle and settled hooks. */
  readonly transitionService: {
    /** Registers an `onCreate` hook. */
    onCreate(
      criteria: RouterHookMatchCriteria,
      callback: (transition: HookTransition) => void,
      options?: RouterHookRegOptions,
    ): RouterDeregisterFn;
    /** Registers an `onBefore` hook. */
    onBefore(
      criteria: RouterHookMatchCriteria,
      callback: (transition: HookTransition) => RouterHookResult,
      options?: RouterHookRegOptions,
    ): RouterDeregisterFn;
    /** Registers an `onStart` hook. */
    onStart(
      criteria: RouterHookMatchCriteria,
      callback: (transition: HookTransition) => RouterHookResult,
      options?: RouterHookRegOptions,
    ): RouterDeregisterFn;
    /** Registers an `onExit` hook. */
    onExit(
      criteria: RouterHookMatchCriteria,
      callback: (
        transition: HookTransition,
        state: RouterStateDeclaration,
      ) => RouterHookResult,
      options?: RouterHookRegOptions,
    ): RouterDeregisterFn;
    /** Registers an `onRetain` hook. */
    onRetain(
      criteria: RouterHookMatchCriteria,
      callback: (
        transition: HookTransition,
        state: RouterStateDeclaration,
      ) => RouterHookResult,
      options?: RouterHookRegOptions,
    ): RouterDeregisterFn;
    /** Registers an `onEnter` hook. */
    onEnter(
      criteria: RouterHookMatchCriteria,
      callback: (
        transition: HookTransition,
        state: RouterStateDeclaration,
      ) => RouterHookResult,
      options?: RouterHookRegOptions,
    ): RouterDeregisterFn;
    /** Registers an `onFinish` hook. */
    onFinish(
      criteria: RouterHookMatchCriteria,
      callback: (transition: HookTransition) => RouterHookResult,
      options?: RouterHookRegOptions,
    ): RouterDeregisterFn;
    /** Registers an `onSuccess` hook. */
    onSuccess(
      criteria: RouterHookMatchCriteria,
      callback: (transition: HookTransition) => void,
      options?: RouterHookRegOptions,
    ): RouterDeregisterFn;
    /** Registers an `onError` hook. */
    onError(
      criteria: RouterHookMatchCriteria,
      callback: (transition: HookTransition) => void,
      options?: RouterHookRegOptions,
    ): RouterDeregisterFn;
  };
}

/** A transition carrying UI-Router's resolve subsystem (`injector` and `addResolvable`). */
export interface ResolveTransition extends HookTransition {
  /** Returns a dependency injector scoped to `state` (or the full `to` path). */
  injector(state?: RouterStateOrName, pathName?: string): RouterInjector;
  /** Attaches a resolvable to `state`'s node on this transition's `to` path. */
  addResolvable(
    resolvable: RouterResolvableLiteral,
    state?: RouterStateOrName,
  ): void;
}

/**
 * The router surface {@link resolve} requires: a {@link HookRouter} whose
 * transitions provide UI-Router's resolve subsystem (`injector` and
 * `addResolvable`). `@uirouter/core`'s `UIRouter` and `ui-router-runtime`'s
 * `UIRouter` with `resolvesPlugin` (`ui-router-runtime/resolves`) both satisfy
 * it.
 */
export interface ResolveRouter extends HookRouter {
  /** The router's in-flight transition, carrying resolve methods. */
  readonly globals: {
    /** The currently running transition, if any. */
    readonly transition?: ResolveTransition | null;
  };
}

/** Infers the concrete transition type a {@link HookRouter}'s `globals.transition` holds. */
export type HookTransitionOf<TRouter extends HookRouter> = TRouter extends {
  /** Router globals carrying the active transition. */
  readonly globals: {
    /** The currently running transition, if any. */
    readonly transition?: infer T;
  };
}
  ? [NonNullable<T>] extends [never]
    ? HookTransition
    : NonNullable<T> extends HookTransition
      ? NonNullable<T>
      : HookTransition
  : HookTransition;

/** Infers the concrete resolve-capable transition type of a {@link ResolveRouter}. */
export type ResolveTransitionOf<TRouter extends ResolveRouter> =
  TRouter extends {
    /** Router globals carrying the active transition. */
    readonly globals: {
      /** The currently running transition, if any. */
      readonly transition?: infer T;
    };
  }
    ? [NonNullable<T>] extends [never]
      ? ResolveTransition
      : NonNullable<T> extends ResolveTransition
        ? NonNullable<T>
        : ResolveTransition
    : ResolveTransition;

/** Infers the concrete injector type returned by `transition.injector()`. */
export type InjectorOf<TTransition extends ResolveTransition> =
  ReturnType<TTransition['injector']> extends RouterInjector
    ? ReturnType<TTransition['injector']>
    : RouterInjector;
