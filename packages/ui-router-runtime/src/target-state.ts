/**
 * Core's `TargetState` with no runtime dependencies: a transition's
 * destination, resolved against the runtime state tree (#2636).
 *
 * @internal
 * @module
 */

import { isString } from './params.ts';
import { stringify } from './rejection.ts';
import { StateObject } from './state-tree.ts';
import type {
  StateDeclaration,
  StateOrName,
  StateRegistry,
} from './state-tree.ts';

import type { RawParams } from '@repo/router-url/url-format';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

// The url matcher's RawParams: core's shape, `any` values, so every entry names one type.
export type { RawParams };

/** Core's `TransitionOptions`; the transition fields stay opaque until R2b. */
export interface TransitionOptions {
  /** Whether to update the url: `'replace'` replaces the history entry. */
  location?: boolean | 'replace';
  /** The state a relative target name resolves against. */
  relative?: StateOrName | null;
  /** Whether to inherit param values from the current state. */
  inherit?: boolean;
  /** Unused; kept for core compatibility. */
  notify?: boolean;
  /** Reloads every state, or the named state and its descendants. */
  reload?: boolean | StateOrName;
  /** Any value, for hooks to read. */
  custom?: unknown;
  /** Whether the transition may supersede one in flight. */
  supercede?: boolean;
  /** The state that `reload` resolved to. */
  reloadState?: StateObject;
  /** The transition this one redirects. */
  redirectedFrom?: unknown;
  /** Returns the transition in flight when this one was created. */
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- core's current transition, which R2b types
  current?: () => unknown;
  /** What started the transition. */
  source?: 'sref' | 'url' | 'redirect' | 'otherwise' | 'unknown';
}

/** A redirect or `go()` target as a plain object: core's `TargetStateDef`. */
export interface TargetStateDef {
  /** The target state, by name or object. */
  state: StateOrName;
  /** The target param values. */
  params?: RawParams;
  /** The transition options. */
  options?: TransitionOptions;
}

/**
 * Whether a value is a {@link TargetStateDef}: a `state` name, or an object
 * with a string name. Core's static `TargetState.isDef`, which `./compat` adds.
 */
export const isTargetStateDef = (value: unknown): value is TargetStateDef => {
  if (typeof value !== 'object' || value === null || !('state' in value))
    return false;

  const { state } = value;

  if (isString(state)) return state !== '';

  return (
    typeof state === 'object' &&
    state !== null &&
    'name' in state &&
    isString(state.name)
  );
};

/**
 * A target state, params and options. It is valid when the state is
 * registered; an unknown state stays as an invalid target with an error.
 */
export class TargetState {
  readonly #registry: StateRegistry;
  readonly #identifier: StateOrName;
  readonly #params: RawParams;
  readonly #options: TransitionOptions;
  readonly #definition: StateObject | undefined;

  /** Throws, as core does, for a relative name without a resolvable `relative` option. */
  constructor(
    registry: StateRegistry,
    identifier: StateOrName,
    params?: RawParams | null,
    options?: TransitionOptions | null,
  ) {
    this.#registry = registry;
    this.#identifier = identifier;
    this.#params = { ...params };
    this.#options = { ...options };
    this.#definition = registry.matcher.find(
      identifier,
      this.#options.relative ?? undefined,
    );
  }

  /** The registered state's name, or the identifier when none is found. */
  name(): string {
    // SAFETY: core returns an unregistered declaration identifier as is.
    return (this.#definition?.name || this.#identifier) as string;
  }

  /** The state name or object this target was created with. */
  identifier(): StateOrName {
    return this.#identifier;
  }

  /** The target param values. */
  params(): RawParams {
    return this.#params;
  }

  /** The transition options. */
  options(): TransitionOptions {
    return this.#options;
  }

  /** The registered state, if found. */
  $state(): StateObject | undefined {
    return this.#definition;
  }

  /** The registered state's declaration, if found. */
  state(): StateDeclaration | undefined {
    return this.#definition?.self;
  }

  /** Whether the target state is registered. */
  exists(): boolean {
    return this.#definition !== undefined;
  }

  /** Whether the target exists and its params are valid. */
  valid(): boolean {
    return !this.error();
  }

  /** Why the target is invalid, or undefined when it is valid. */
  error(): string | undefined {
    if (this.#definition) return undefined;

    const base = this.#options.relative;

    if (!DEV) return `${base ? 'UIR22' : 'UIR23'} ${this.name()}`;

    if (base) {
      const baseName = isString(base)
        ? base
        : // Core interpolates a nameless base: the root's fqn, or a declaration as is.
          base.name ||
          (base instanceof StateObject ? base.toString() : '[object Object]');

      return `Could not resolve '${this.name()}' from state '${baseName}'`;
    }

    return `No such state '${this.name()}'`;
  }

  /** Compact debug string for the target. */
  toString(): string {
    return `'${this.name()}'${stringify(this.#params)}`;
  }

  /** A copy targeting another state, with the same params and options. */
  withState(state: StateOrName): TargetState {
    return new TargetState(this.#registry, state, this.#params, this.#options);
  }

  /** A copy with these params merged in, or instead when `replace` is true. */
  withParams(params: RawParams, replace = false): TargetState {
    return new TargetState(
      this.#registry,
      this.#identifier,
      replace ? params : { ...this.#params, ...params },
      this.#options,
    );
  }

  /** A copy with these options merged in, or instead when `replace` is true. */
  withOptions(options: TransitionOptions, replace = false): TargetState {
    return new TargetState(
      this.#registry,
      this.#identifier,
      this.#params,
      replace ? options : { ...this.#options, ...options },
    );
  }
}
