import type { Scope } from 'effect';

import type {
  RouterDeregisterFn,
  RouterParams,
  RouterStateDeclaration,
  RouterStateObject,
  RouterStateOrName,
  RouterTransition,
} from '@repo/router-types';

/** A pre-built transition target: the members core's and the runtime's `TargetState` share. */
export interface HookTargetState {
  /** The name of the state this target points to. */
  name(): string;
  /** The target parameter values. */
  params(): RouterParams;
  /** Whether the target state is registered. */
  exists(): boolean;
  /** Whether the target state and params are valid. */
  valid(): boolean;
}

/** Options passed when creating a redirect target: the fields core's and the runtime's `TransitionOptions` share. */
export interface HookTransitionOptions {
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
export interface HookRegistrationOptions {
  /** Higher runs first among hooks on the same state; defaults to `0`. */
  priority?: number;
  /** Deregisters the hook after this many invocations. */
  invokeLimit?: number;
}

/** Predicate matching a state in {@link HookCriteria}. */
export type HookMatchStateFn<
  TTransition extends RouterTransition = HookTransition,
> = (
  state?: RouterStateObject & {
    /** The state declaration's `data`, inherited from its parent's. */
    readonly data?: unknown;
  },
  transition?: TTransition,
) => boolean;

/** A single path criterion: glob string, boolean, or state predicate. */
export type HookCriterion<
  TTransition extends RouterTransition = HookTransition,
> = string | boolean | HookMatchStateFn<TTransition>;

/** Criteria selecting which transitions a hook runs for. */
export type HookCriteria<
  TTransition extends RouterTransition = HookTransition,
> = {
  /** Matches the transition's destination state. */
  to?: HookCriterion<TTransition>;
  /** Matches the transition's source state. */
  from?: HookCriterion<TTransition>;
  /** Matches each state being exited. */
  exiting?: HookCriterion<TTransition>;
  /** Matches each state being retained. */
  retained?: HookCriterion<TTransition>;
  /** Matches each state being entered. */
  entering?: HookCriterion<TTransition>;
};

/** Resolve policy controlling when and how a resolve runs: core's `ResolvePolicy`. */
export interface EffectResolvePolicy {
  /** `'LAZY'` (default) fetches on state entry; `'EAGER'` fetches as the transition starts. */
  readonly when?: 'LAZY' | 'EAGER';
  /**
   * `'WAIT'` (default) awaits and unwraps the promise; `'NOWAIT'` passes the
   * promise through; a function receives the resolve value and returns a
   * promise the transition awaits.
   */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's CustomAsyncPolicy takes and returns untyped resolve values
  readonly async?: 'WAIT' | 'NOWAIT' | ((data: any) => Promise<any>);
}

/** Structural shape of a core `Resolvable` attached to a transition's path node. */
export interface ResolveResolvable {
  /** The dependency injection token for the resolve. */
  readonly token: unknown;
  /** The function producing the resolve's value; both cores clear it once resolved. */
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- core types Resolvable.resolveFn as Function
  readonly resolveFn: Function;
  /** Fetches or returns the promise for this resolvable's value. */
  get(
    resolveContext: {
      /** Returns the effective policy for `resolvable`. */
      getPolicy(resolvable: ResolveResolvable): {
        /** The effective async policy (`'WAIT'`, `'NOWAIT'`, or a custom function). */
        readonly async?: unknown;
      };
    },
    trans?: HookTransition,
    // oxlint-disable-next-line anti-slop/no-unknown-returns -- resolve values are untyped across both cores
  ): Promise<unknown>;
}

/** Plain resolvable descriptor accepted by `transition.addResolvable`. */
export interface ResolveLiteral {
  /** The dependency injection token for the resolve. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's ResolvableLiteral tokens are untyped
  token: any;
  /** Function producing the resolve's value or promise. */
  // oxlint-disable-next-line typescript/no-unsafe-function-type -- core types ResolvableLiteral.resolveFn as Function
  resolveFn: Function;
  /** Optional resolve policy overriding state and global defaults. */
  policy?: EffectResolvePolicy;
  /** Dependency tokens resolved before invoking `resolveFn`. */
  // oxlint-disable-next-line typescript/no-explicit-any -- core's ResolvableLiteral deps are untyped tokens
  deps?: any[];
}

/**
 * The literal `effectResolve` builds: a {@link ResolveLiteral} that records, for
 * the compiler alone, the services `R` its Effect needs. A literal annotated
 * `ResolveLiteral`, or a state annotated `StateDeclaration`, forgets them.
 */
export interface EffectResolveLiteral<R = never> extends ResolveLiteral {
  /** Never set: carries `R` from `effectResolve` to {@link ResolveRequirementsOf}. */
  // A string key, inlined: declaration emit cannot name an unexported symbol in a spread copy.
  readonly '~ui-router-effect/requirements'?: () => R;
}

// A plain literal needs no service; one whose `resolveFn` is the bare `Function` may be a widened `effectResolve`.
type LiteralRequirements<L> = unknown extends L
  ? unknown
  : L extends unknown
    ? '~ui-router-effect/requirements' extends keyof L
      ? // The key alone, `undefined` included: a spread can widen `policy`, and emitted declarations spell the optional out.
        L extends {
          /** The services the literal's Effect needs. */
          readonly '~ui-router-effect/requirements'?:
            | (() => infer R)
            | undefined;
        }
        ? R
        : unknown
      : L extends {
            /** The literal's function. */
            readonly resolveFn: infer F;
          }
        ? // oxlint-disable-next-line typescript/no-unsafe-function-type -- core types ResolvableLiteral.resolveFn as Function
          Function extends F
          ? unknown
          : never
        : never
    : never;

type StateRequirements<S> = unknown extends S
  ? unknown
  : S extends {
        /** The state's resolves. */
        readonly resolve?: infer T;
      }
    ? 'resolve' extends keyof S
      ? T extends readonly (infer L)[]
        ? LiteralRequirements<L>
        : never
      : never
    : never;

/**
 * The services that the `effectResolve` declarations in a tuple of states
 * need, for `declaredResolves`:
 * `declaredResolves<ResolveRequirementsOf<typeof states>>(router)`.
 *
 * It always includes `Scope`, which `declaredResolves` needs itself, so it is
 * `Scope.Scope` where the states need nothing. `Layer.effectDiscard` on Effect
 * 4 and `Layer.scopedDiscard` on Effect 3 provide the scope: exclude it when
 * annotating the `Layer` they build, with
 * `Exclude<ResolveRequirementsOf<typeof states>, Scope.Scope>`.
 *
 * It is `unknown`, which no runtime provides, when a type no longer says what
 * is needed: a state annotated `StateDeclaration`, or an array of states that
 * is not a tuple. Declare the list `as const`, or write `[typeof inbox]`.
 *
 * A state whose type has lost its `resolve`, or that the tuple leaves out, adds
 * nothing, so what it needs goes unchecked.
 */
export type ResolveRequirementsOf<TStates extends readonly unknown[]> =
  number extends TStates['length']
    ? unknown
    : Scope.Scope | StateRequirements<TStates[number]>;

/** Structural shape of a resolve injector: core's `UIInjector`. */
export interface ResolveInjector {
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
export interface HookPathNode {
  /** The node's registered state. */
  readonly state: {
    /** The state's name. */
    readonly name: string;
  };
  /** The node's resolvables, when the core has a resolve subsystem. */
  readonly resolvables?: readonly ResolveResolvable[];
}

/**
 * The transition surface Effect hooks read; both `@uirouter/core`'s and
 * `ui-router-runtime`'s `Transition` satisfy it.
 *
 * Reads the optional `_aborted` member that `@uirouter/core` marks
 * `@internal` (and `ui-router-runtime` exposes), pinned against
 * `@uirouter/core`, `@uirouter/core-floor`, and `ui-router-runtime` in the
 * type test.
 */
export interface HookTransition extends RouterTransition {
  /** Whether `abort()` has been called on this transition (marked `@internal` in `@uirouter/core`). */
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
        options?: HookTransitionOptions,
      ): HookTargetState;
    };
  };
  /** One tree-change path of nodes along this transition. */
  treeChanges(pathname: 'to' | 'entering' | 'exiting'): readonly HookPathNode[];
}

/**
 * The router surface Effect transition hooks require; both `@uirouter/core`'s
 * `UIRouter` and `ui-router-runtime`'s headless `UIRouter` satisfy it.
 *
 * Requires `_disposed` and `transitionService.onCreate` (both marked
 * `@internal` in `@uirouter/core` and exposed on `ui-router-runtime`), pinned
 * against `@uirouter/core`, `@uirouter/core-floor`, and `ui-router-runtime`
 * in the type test.
 */
export interface HookRouter {
  /** The router's unique sequence id. */
  readonly $id: number;
  /** Whether the router has been disposed (marked `@internal` in `@uirouter/core`). */
  readonly _disposed: boolean;
  /** The router's in-flight transition, used to infer the concrete transition type. */
  readonly globals: {
    /** The currently running transition, if any. */
    readonly transition?: HookTransition | null | undefined;
  };
  /** Registers an object whose `dispose()` runs when the router is disposed. */
  disposable(disposable: { dispose(): void }): void;
  /** The router's state service, to construct redirect targets. */
  readonly stateService: {
    /** Creates a target state for redirecting a transition. */
    target(
      identifier: RouterStateOrName,
      params?: RouterParams,
      options?: HookTransitionOptions,
    ): HookTargetState;
  };
  /** The router's transition service, to register lifecycle and settled hooks. */
  readonly transitionService: {
    /** Registers an `onCreate` hook (marked `@internal` in `@uirouter/core`). */
    onCreate(
      criteria: HookCriteria,
      callback: (transition: HookTransition) => void,
      options?: HookRegistrationOptions,
    ): RouterDeregisterFn;
    /** Registers an `onBefore` hook. */
    onBefore(
      criteria: HookCriteria,
      callback: (
        transition: HookTransition,
      ) => boolean | void | Promise<boolean | void>,
      options?: HookRegistrationOptions,
    ): RouterDeregisterFn;
    /** Registers an `onStart` hook. */
    onStart(
      criteria: HookCriteria,
      callback: (
        transition: HookTransition,
      ) => boolean | void | Promise<boolean | void>,
      options?: HookRegistrationOptions,
    ): RouterDeregisterFn;
    /** Registers an `onExit` hook. */
    onExit(
      criteria: HookCriteria,
      callback: (
        transition: HookTransition,
        state: RouterStateDeclaration,
      ) => boolean | void | Promise<boolean | void>,
      options?: HookRegistrationOptions,
    ): RouterDeregisterFn;
    /** Registers an `onRetain` hook. */
    onRetain(
      criteria: HookCriteria,
      callback: (
        transition: HookTransition,
        state: RouterStateDeclaration,
      ) => boolean | void | Promise<boolean | void>,
      options?: HookRegistrationOptions,
    ): RouterDeregisterFn;
    /** Registers an `onEnter` hook. */
    onEnter(
      criteria: HookCriteria,
      callback: (
        transition: HookTransition,
        state: RouterStateDeclaration,
      ) => boolean | void | Promise<boolean | void>,
      options?: HookRegistrationOptions,
    ): RouterDeregisterFn;
    /** Registers an `onFinish` hook. */
    onFinish(
      criteria: HookCriteria,
      callback: (
        transition: HookTransition,
      ) => boolean | void | Promise<boolean | void>,
      options?: HookRegistrationOptions,
    ): RouterDeregisterFn;
    /** Registers an `onSuccess` hook. */
    onSuccess(
      criteria: HookCriteria,
      callback: (transition: HookTransition) => void,
      options?: HookRegistrationOptions,
    ): RouterDeregisterFn;
    /** Registers an `onError` hook. */
    onError(
      criteria: HookCriteria,
      callback: (transition: HookTransition) => void,
      options?: HookRegistrationOptions,
    ): RouterDeregisterFn;
  };
}

/** A transition carrying UI-Router's resolve subsystem (`injector` and `addResolvable`). */
export interface ResolveTransition extends HookTransition {
  /** Returns a dependency injector scoped to `state` (or the full `to` path). */
  injector(state?: RouterStateOrName, pathName?: string): ResolveInjector;
  /** Attaches a resolvable to `state`'s node on this transition's `to` path. */
  addResolvable(resolvable: ResolveLiteral, state?: RouterStateOrName): void;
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
    readonly transition?: ResolveTransition | null | undefined;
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
  ReturnType<TTransition['injector']> extends ResolveInjector
    ? ReturnType<TTransition['injector']>
    : ResolveInjector;
