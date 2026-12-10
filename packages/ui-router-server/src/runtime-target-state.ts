/**
 * Core's `TargetState` with no runtime dependencies: a transition's
 * destination, resolved against the runtime state tree (#2636).
 *
 * @internal
 * @module
 */

import { stringify } from './runtime-rejection.ts';
import { StateObject } from './runtime-state-tree.ts';
import type {
  StateDeclaration,
  StateOrName,
  StateRegistry,
} from './runtime-state-tree.ts';

/** Param values by name, as a caller passes them. */
// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- core's RawParams holds untyped (`any`) values
export type RawParams = Partial<Record<string, unknown>>;

/** Core's `TransitionOptions`; the transition fields stay opaque until R2b. */
export interface TransitionOptions {
  location?: boolean | 'replace';
  /** The state a relative target name resolves against. */
  relative?: StateOrName | null;
  inherit?: boolean;
  notify?: boolean;
  reload?: boolean | StateOrName;
  custom?: unknown;
  supercede?: boolean;
  reloadState?: StateObject;
  redirectedFrom?: unknown;
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- core's current transition, which R2b types
  current?: () => unknown;
  source?: 'sref' | 'url' | 'redirect' | 'otherwise' | 'unknown';
}

/** A redirect or `go()` target as a plain object: core's `TargetStateDef`. */
export interface TargetStateDef {
  state: StateOrName;
  params?: RawParams;
  options?: TransitionOptions;
}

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

  /** Whether a value is a {@link TargetStateDef}: a `state` name, or an object with a string name. */
  static isDef(value: unknown): value is TargetStateDef {
    if (typeof value !== 'object' || value === null || !('state' in value))
      return false;

    const { state } = value;

    if (typeof state === 'string') return state !== '';

    return (
      typeof state === 'object' &&
      state !== null &&
      'name' in state &&
      typeof state.name === 'string'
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

  params(): RawParams {
    return this.#params;
  }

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

  exists(): boolean {
    return this.#definition !== undefined;
  }

  valid(): boolean {
    return !this.error();
  }

  /** Why the target is invalid, or undefined when it is valid. */
  error(): string | undefined {
    if (this.#definition) return undefined;

    const base = this.#options.relative;

    if (base) {
      const baseName =
        // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's union: a state name, or a declaration or state
        typeof base === 'string'
          ? base
          : // Core interpolates a nameless base: the root's fqn, or a declaration as is.
            base.name ||
            (base instanceof StateObject ? base.toString() : '[object Object]');

      return `Could not resolve '${this.name()}' from state '${baseName}'`;
    }

    return `No such state '${this.name()}'`;
  }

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
