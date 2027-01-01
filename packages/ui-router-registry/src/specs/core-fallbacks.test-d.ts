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

// Both routers' types fit the stand-ins this package declares; @repo/router-types checks its own.
export const coreFits: [
  Assignable<Core.HrefOptions, Fallbacks.FallbackHrefOptions>,
  Assignable<Core.StateService, Fallbacks.FallbackStateService>,
  Assignable<Core.TargetState, Fallbacks.FallbackTargetState>,
  Assignable<Core.TransitionOptions, Fallbacks.FallbackTransitionOptions>,
  Assignable<Core.TransitionPromise, Fallbacks.FallbackTransitionPromise>,
] = [true, true, true, true, true];

export const runtimeFits: [
  Assignable<Runtime.HrefOptions, Fallbacks.FallbackHrefOptions>,
  Assignable<Runtime.StateService, Fallbacks.FallbackStateService>,
  Assignable<Runtime.TargetState, Fallbacks.FallbackTargetState>,
  Assignable<Runtime.TransitionPromise, Fallbacks.FallbackTransitionPromise>,
] = [true, true, true, true];

// A caller's options stand where either router takes them.
export const optionsFit: [
  Assignable<Fallbacks.FallbackHrefOptions, Core.HrefOptions>,
  Assignable<Fallbacks.FallbackHrefOptions, Runtime.HrefOptions>,
  Assignable<Fallbacks.FallbackTransitionOptions, Core.TransitionOptions>,
  Assignable<Fallbacks.FallbackTransitionOptions, Runtime.TransitionOptions>,
] = [true, true, true, true];
