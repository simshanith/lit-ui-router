// `tsc --noEmit` is the assertion, so this file rides typecheck:tsc, and typecheck:peer-floor at core's floor.
// The structural stand-ins are checked without core in tools/dts-backtest/coreless.
import type * as Core from '@uirouter/core';
import type * as Runtime from 'ui-router-runtime';

import type * as Fallbacks from '../core-fallbacks.js';
import type {
  TargetArgs,
  TypedRouteSnapshot,
  TypedStateService,
} from '../index.js';

/** Identity, which assignability can't show: methods compare bivariantly. */
/* oxlint-disable typescript/no-unnecessary-type-parameters -- the one-use G defers both conditionals, so they compare by identity */
type Same<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;
/* oxlint-enable typescript/no-unnecessary-type-parameters */

type Assignable<From, To> = [From] extends [To] ? true : false;

declare const service: TypedStateService;

type Untyped = { name: 'untyped' };

// Where core is installed, each type is core's own, not a stand-in.
export const cores: [
  Same<
    Parameters<typeof service.href<Untyped>>[2],
    Core.HrefOptions | undefined
  >,
  Same<TargetArgs<Untyped, 1>[0], Core.RawParams | undefined>,
  Same<Awaited<ReturnType<typeof service.reload>>, Core.StateObject>,
  Same<ReturnType<typeof service.target<Untyped>>, Core.TargetState>,
  Same<TypedRouteSnapshot['transition'], Core.Transition | undefined>,
  Same<
    Parameters<typeof service.go<Untyped>>[2],
    Core.TransitionOptions | undefined
  >,
  Same<ReturnType<typeof service.go<Untyped>>, Core.TransitionPromise>,
  Same<TypedStateService['current'], Core.StateDeclaration>,
  Same<TypedStateService['lazyLoad'], Core.StateService['lazyLoad']>,
] = [true, true, true, true, true, true, true, true, true];

type Fits<Router extends Record<keyof Stands, unknown>> = {
  [K in keyof Stands]: Assignable<Router[K], Stands[K]>;
};

interface Stands {
  declaration: Fallbacks.FallbackStateDeclaration;
  href: Fallbacks.FallbackHrefOptions;
  object: Fallbacks.FallbackStateObject;
  options: Fallbacks.FallbackTransitionOptions;
  promise: Fallbacks.FallbackTransitionPromise;
  service: Fallbacks.FallbackStateService;
  stateOrName: Fallbacks.FallbackStateOrName;
  target: Fallbacks.FallbackTargetState;
  transition: Fallbacks.FallbackTransition;
}

// Both routers' types fit the stand-ins. Core declares that a navigation resolves to a `StateObject`, and the
// runtime to a `StateDeclaration`; an app without core has the runtime's.
export const coreFits: Fits<{
  declaration: Core.StateDeclaration;
  href: Core.HrefOptions;
  object: Core.StateObject;
  options: Core.TransitionOptions;
  promise: Promise<Core.StateDeclaration> & { transition: Core.Transition };
  service: Core.StateService;
  stateOrName: Core.StateOrName;
  target: Core.TargetState;
  transition: Core.Transition;
}> = {
  declaration: true,
  href: true,
  object: true,
  options: true,
  promise: true,
  service: true,
  stateOrName: true,
  target: true,
  transition: true,
};

export const runtimeFits: Fits<{
  declaration: Runtime.StateDeclaration;
  href: Runtime.HrefOptions;
  object: Runtime.StateObject;
  options: Runtime.TransitionOptions;
  promise: Runtime.TransitionPromise;
  service: Runtime.StateService;
  stateOrName: Runtime.StateOrName;
  target: Runtime.TargetState;
  transition: Runtime.Transition;
}> = {
  declaration: true,
  href: true,
  object: true,
  options: true,
  promise: true,
  service: true,
  stateOrName: true,
  target: true,
  transition: true,
};

// A caller's options and declarations stand where the runtime takes them.
export const runtimeTakes: [
  Assignable<Fallbacks.FallbackStateDeclaration, Runtime.StateDeclaration>,
  Assignable<
    Omit<Fallbacks.FallbackTransitionOptions, 'relative' | 'reload'>,
    Runtime.TransitionOptions
  >,
] = [true, true];
