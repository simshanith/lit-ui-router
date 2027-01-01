/**
 * Structural stand-ins for the `@uirouter/core` types the registry names, for
 * an app that doesn't install core. `@repo/router-types` has the ones the
 * agnostic packages share; these are the rest. It emits nothing.
 */
import type {
  RouterParams,
  RouterStateDeclaration,
  RouterStateObject,
  RouterStateOrName,
  RouterTransition,
} from '@repo/router-types';

/** What `href` takes as options, in core and in `ui-router-runtime`. */
export interface FallbackHrefOptions {
  /** The state a relative name resolves against. */
  relative?: RouterStateOrName;
  /** Whether a state without a url uses its nearest ancestor's. */
  lossy?: boolean;
  /** Whether the current params fill in those not given. */
  inherit?: boolean;
  /** Whether to build the full url, protocol and host included. */
  absolute?: boolean;
}

/** The transition options a caller sets; the ones a router sets itself are left out. */
export interface FallbackTransitionOptions {
  /** Whether to update the url: `'replace'` replaces the history entry. */
  location?: boolean | 'replace';
  /** The state a relative target name resolves against. */
  relative?: RouterStateOrName;
  /** Whether to inherit param values from the current state. */
  inherit?: boolean;
  /** Unused; kept for core compatibility. */
  notify?: boolean;
  /** Reloads every state, or the named state and its descendants. */
  reload?: boolean | RouterStateOrName;
  /** Any value, for hooks to read. */
  custom?: unknown;
  /** Whether the transition may supersede one in flight. */
  supercede?: boolean;
  /** What started the transition. */
  source?: 'sref' | 'url' | 'redirect' | 'otherwise' | 'unknown';
}

/** What `go` and `transitionTo` return. */
export interface FallbackTransitionPromise extends Promise<RouterStateDeclaration> {
  /** The transition it started; absent when none was. */
  readonly transition?: RouterTransition;
}

/** What `target` returns: the reads core's and the runtime's `TargetState` share. */
export interface FallbackTargetState {
  /** The state's name, or the identifier when no such state exists. */
  name(): string;
  /** The state name or object the target was created with. */
  identifier(): RouterStateOrName;
  /** The target param values. */
  params(): RouterParams;
  /** The registered state, if found. */
  $state(): RouterStateObject | undefined;
  /** The registered state's declaration, if found. */
  state(): RouterStateDeclaration | undefined;
  /** Whether the target state is registered. */
  exists(): boolean;
  /** Whether the target exists and its params are valid. */
  valid(): boolean;
  /** Why the target is invalid, or `undefined` when it is valid. */
  error(): string | undefined;
}

/**
 * The reads core's and the runtime's `StateService` share, but for the seven
 * members `TypedStateService` declares itself.
 */
export interface FallbackStateService {
  /** The transition in flight. */
  readonly transition: RouterTransition | null | undefined;
  /** The current state's param values. */
  readonly params: RouterParams;
  /** The current state's declaration. */
  readonly current: RouterStateDeclaration;
  /** The current state. */
  readonly $current: RouterStateObject | undefined;
  /** Every registered declaration. */
  get(): RouterStateDeclaration[];
  /** The registered declaration, resolved relative to `base` or the current state. */
  get(
    stateOrName: RouterStateOrName,
    base?: RouterStateOrName,
  ): RouterStateDeclaration | null;
}
