/**
 * Structural stand-ins for the `@uirouter/core` types the registry names, for
 * an app that doesn't install core: what core's and `ui-router-runtime`'s
 * objects share. They extend `@repo/router-types`, whose shapes hold only what
 * the agnostic packages read. It emits nothing.
 */
import type {
  RouterParams,
  RouterStateDeclaration,
  RouterStateObject,
  RouterTransition,
} from '@repo/router-types';

/** Stands in for core's `StateDeclaration` in an app without core. */
export interface FallbackStateDeclaration extends RouterStateDeclaration {
  /** The parent state, when the name doesn't carry it. */
  readonly parent?: string | FallbackStateDeclaration;
  /** The state's url pattern, relative to its parent's. */
  readonly url?: string | null;
  /** The declarations of the state's params, by id. */
  readonly params?: RouterParams;
  /** Whether a change to the state's params alone leaves it entered. */
  readonly dynamic?: boolean;
  /** Whether a change to its query params alone reloads the state. */
  readonly reloadOnSearch?: boolean;
}

// Not exported: an app's declarations would print it, or the indexed access it replaces, as an import of our `dist`.
type StateData = RouterStateDeclaration extends {
  /** The declared type. */
  readonly data?: infer D;
}
  ? D
  : never;

/** Stands in for core's `StateObject` in an app without core. */
export interface FallbackStateObject extends RouterStateObject {
  /** The declaration the state was registered with. */
  readonly self: FallbackStateDeclaration;
  /** The parent state; `null` for the root. */
  readonly parent: FallbackStateObject | null;
  /** The state's ancestors from the root, the state last. */
  readonly path: readonly FallbackStateObject[];
  /** The nearest state with a url, itself included. */
  readonly navigable: FallbackStateObject | null | undefined;
  /** Whether the state is abstract. */
  readonly abstract: boolean | undefined;
  /** The app's data for the state, its ancestors' included. */
  readonly data?: StateData;
  /** The state's name. */
  toString(): string;
}

/** A state name, declaration or registered state, in an app without core. */
export type FallbackStateOrName =
  | string
  | FallbackStateDeclaration
  | FallbackStateObject;

/** Stands in for core's `HrefOptions` in an app without core. */
export interface FallbackHrefOptions {
  /** The state a relative name resolves against. */
  relative?: FallbackStateOrName;
  /** Whether a state without a url uses its nearest ancestor's. */
  lossy?: boolean;
  /** Whether the current params fill in those not given. */
  inherit?: boolean;
  /** Whether to build the full url, protocol and host included. */
  absolute?: boolean;
}

/**
 * Stands in for core's `TransitionOptions` in an app without core: the options
 * a caller sets, without the ones a router sets itself.
 */
export interface FallbackTransitionOptions {
  /** Whether to update the url: `'replace'` replaces the history entry. */
  location?: boolean | 'replace';
  /** The state a relative target name resolves against. */
  relative?: FallbackStateOrName | null;
  /** Whether to inherit param values from the current state. */
  inherit?: boolean;
  /** Unused; kept for core compatibility. */
  notify?: boolean;
  /** Reloads every state, or the named state and its descendants. */
  reload?: boolean | FallbackStateOrName;
  /** Any value, for hooks to read. */
  custom?: unknown;
  /** Whether the transition may supersede one in flight. */
  supercede?: boolean;
  /** What started the transition. */
  source?: 'sref' | 'url' | 'redirect' | 'otherwise' | 'unknown';
}

/** Stands in for core's `Transition` in an app without core. */
export interface FallbackTransition extends RouterTransition {
  /** Settles when the transition does, with the entered state's declaration. */
  readonly promise: Promise<FallbackStateDeclaration>;
  /** Whether it is the router's latest transition. */
  readonly isActive: () => boolean;
  /** The registered state the transition leaves. */
  $from(): FallbackStateObject;
  /** The registered state the transition enters. */
  $to(): FallbackStateObject;
  /** The state the transition leaves. */
  from(): FallbackStateDeclaration;
  /** The state the transition enters. */
  to(): FallbackStateDeclaration;
  /** The target the transition was created with. */
  targetState(): FallbackTargetState;
  /** The param values of a path, the `to` path by default. */
  params(
    pathname?: 'to' | 'from' | 'entering' | 'exiting' | 'retained',
  ): RouterParams;
  /** The same values, as the type the caller names. */
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- both routers' own overload
  params<T>(pathname?: 'to' | 'from' | 'entering' | 'exiting' | 'retained'): T;
  /** The transition this one was redirected from. */
  redirectedFrom(): FallbackTransition | null;
  /** The options the transition was started with. */
  options(): FallbackTransitionOptions;
  /** Whether it changes neither state nor params, so doesn't run. */
  ignored(): boolean;
  /** Whether the target exists and its params are valid. */
  valid(): boolean;
}

/** Stands in for core's `TransitionPromise` in an app without core. */
export interface FallbackTransitionPromise extends Promise<FallbackStateDeclaration> {
  /** The transition it started; absent when none was. */
  readonly transition?: FallbackTransition;
}

/** Stands in for core's `TargetState` in an app without core. */
export interface FallbackTargetState {
  /** The state's name, or the identifier when no such state exists. */
  name(): string;
  /** The state name or object the target was created with. */
  identifier(): FallbackStateOrName;
  /** The target param values. */
  params(): RouterParams;
  /** The transition options the target was created with. */
  options(): FallbackTransitionOptions;
  /** The registered state, if found. */
  $state(): FallbackStateObject | undefined;
  /** The registered state's declaration, if found. */
  state(): FallbackStateDeclaration | undefined;
  /** Whether the target state is registered. */
  exists(): boolean;
  /** Whether the target exists and its params are valid. */
  valid(): boolean;
  /** Why the target is invalid, or `undefined` when it is valid. */
  error(): string | undefined;
  /** A copy with another state. */
  withState(state: FallbackStateOrName): FallbackTargetState;
  /** A copy with the params added, or replaced. */
  withParams(params: RouterParams, replace?: boolean): FallbackTargetState;
  /** A copy with the options added, or replaced. */
  withOptions(
    options: FallbackTransitionOptions,
    replace?: boolean,
  ): FallbackTargetState;
}

/**
 * Stands in for core's `StateService` in an app without core, but for the
 * seven members `TypedStateService` declares itself.
 */
export interface FallbackStateService {
  /** The transition in flight. */
  readonly transition: FallbackTransition | null | undefined;
  /** The current state's param values. */
  readonly params: RouterParams;
  /** The current state's declaration. */
  readonly current: FallbackStateDeclaration;
  /** The current state. */
  readonly $current: FallbackStateObject | undefined;
  /** Every registered declaration. */
  get(): FallbackStateDeclaration[];
  /** The registered declaration, resolved relative to `base` or the current state. */
  get(
    stateOrName: FallbackStateOrName,
    base?: FallbackStateOrName,
  ): FallbackStateDeclaration | null;
  /** Gets, or sets, the handler of the errors no caller catches. */
  // oxlint-disable anti-slop/no-unknown-parameters -- a caught value is untyped across both cores
  defaultErrorHandler(
    handler?: (error: unknown) => void,
  ): (error: unknown) => void;
  // oxlint-enable anti-slop/no-unknown-parameters
}
