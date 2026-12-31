// The root, not ./registry.js: an app's `declare module 'ui-router-registry'` needs it loaded.
import type { StateGlob, StateName, UncheckedRef } from './index.js';
import type { CheckRelative, LooseRelative } from './registry.js';
import type { ParamsOf, TargetArgs } from './runtime-params.js';

/** The types {@link TypedMethods} takes from the router a state service belongs to. */
export interface Engine {
  /** An object target: a state's declaration or its `StateObject`. */
  ref: object;
  /** The params of a target the registry can't type. */
  params: unknown;
  /** What `go`, `transitionTo` and `target` take as options. */
  options: unknown;
  /** What `href` takes as options. */
  hrefOptions: unknown;
  /** What `includes` takes as options. */
  includesOptions: unknown;
  /** What `target` returns. */
  target: unknown;
  /** What `go` and `transitionTo` return. */
  promise: unknown;
  /** What `reload` returns. */
  reloaded: unknown;
  /** What `href` returns. */
  href: unknown;
  /** What `is` and `includes` return. */
  active: unknown;
}

type Target<E extends Engine> =
  | StateName
  | LooseRelative
  | UncheckedRef
  | E['ref'];

/**
 * The state service methods the registry types, over one router's own types.
 * The root's `TypedStateService` declares the same signatures by hand, to keep
 * them methods; `runtime.test-d.ts` pins the two together. Until an app
 * registers, params fall back to the runtime's `RawParams`.
 */
export interface TypedMethods<E extends Engine> {
  go<T extends Target<E>>(
    to: T & CheckRelative<T>,
    ...args: TargetArgs<T, E['options']>
  ): E['promise'];

  transitionTo<T extends Target<E>>(
    to: T & CheckRelative<T>,
    ...args: TargetArgs<T, E['options']>
  ): E['promise'];

  target<T extends Target<E>>(
    identifier: T & CheckRelative<T>,
    ...args: TargetArgs<T, E['options']>
  ): E['target'];

  href<T extends Target<E>>(
    stateOrName: T & CheckRelative<T>,
    ...args: TargetArgs<T, E['hrefOptions']>
  ): E['href'];

  reload(reloadState?: StateName | UncheckedRef | E['ref']): E['reloaded'];

  is<N extends StateName>(
    stateOrName: N,
    params?: Partial<ParamsOf<N>>,
    options?: { relative?: E['ref'] | StateName },
  ): E['active'];
  is(
    stateOrName: UncheckedRef | E['ref'],
    params?: E['params'],
    options?: { relative?: E['ref'] | StateName },
  ): E['active'];

  includes<N extends StateName>(
    stateOrName: N | StateGlob,
    params?: Partial<ParamsOf<N>>,
    options?: E['includesOptions'],
  ): E['active'];
  includes(
    stateOrName: UncheckedRef | E['ref'],
    params?: E['params'],
    options?: E['includesOptions'],
  ): E['active'];
}
