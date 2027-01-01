import type {
  ParamsOf,
  ResolvedParamsOf,
  TargetArgs,
  TypedRouteSnapshot,
  TypedStateService,
} from 'ui-router-registry';
import type {
  RouterParams,
  RouterStateDeclaration,
  RouterStateObject,
  RouterTransition,
} from 'ui-router-signals';

import type { Same } from '../same.js';

// The structural types stand in for core's: one that read as `any` is identical to none of these.
export const fallbacks: [
  Same<ParamsOf<'home'>, RouterParams>,
  Same<ResolvedParamsOf<'home'>, RouterParams>,
  Same<TargetArgs<'home', never>, [params?: RouterParams, options?: never]>,
  Same<TypedRouteSnapshot['current'], RouterStateDeclaration | undefined>,
  Same<TypedRouteSnapshot['params'], RouterParams>,
  Same<TypedRouteSnapshot['transition'], RouterTransition | undefined>,
  Same<TypedStateService['current'], RouterStateDeclaration>,
  Same<Awaited<ReturnType<TypedStateService['reload']>>, RouterStateObject>,
  Same<Awaited<ReturnType<TypedStateService['go']>>, RouterStateDeclaration>,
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
