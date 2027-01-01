import type {
  FallbackStateDeclaration,
  FallbackTransition,
  ParamsOf,
  ResolvedParamsOf,
  FallbackParams,
  TargetArgs,
  TypedRouteSnapshot,
  TypedStateService,
} from 'ui-router-registry';

import type { Same } from '../same.js';

// The structural types stand in for core's. `Same` rejects `any`, but not an unresolved type: that takes the
// `@ts-expect-error` lines below, which go unused, and fail, where a type is either.
export const fallbacks: [
  Same<ParamsOf<'home'>, FallbackParams>,
  Same<ResolvedParamsOf<'home'>, FallbackParams>,
  Same<TargetArgs<'home', never>, [params?: FallbackParams, options?: never]>,
  Same<TypedRouteSnapshot['current'], FallbackStateDeclaration | undefined>,
  Same<TypedRouteSnapshot['params'], FallbackParams>,
  Same<TypedRouteSnapshot['transition'], FallbackTransition | undefined>,
  Same<TypedStateService['current'], FallbackStateDeclaration>,
  Same<
    Awaited<ReturnType<TypedStateService['reload']>>,
    FallbackStateDeclaration
  >,
  Same<Awaited<ReturnType<TypedStateService['go']>>, FallbackStateDeclaration>,
] = [true, true, true, true, true, true, true, true, true];

declare const service: TypedStateService;

void service.go('anywhere', { anything: 1 });

// @ts-expect-error -- params are a bag, not a string
void service.go('anywhere', 'anything');

// @ts-expect-error -- an unknown transition option
void service.go('anywhere', {}, { nope: true });

// @ts-expect-error -- a state name is a string
service.includes(1);

// Declaration emit must be able to name what these infer.
export const current = (route: TypedRouteSnapshot) => route.current;

export const transition = (route: TypedRouteSnapshot) => route.transition;
