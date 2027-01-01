// What an app's own declarations name where core isn't installed.
export type {
  RouterParam,
  RouterParams,
  RouterRejection,
} from '@repo/router-types';

export type {
  FallbackHrefOptions,
  FallbackStateDeclaration,
  FallbackStateObject,
  FallbackStateOrName,
  FallbackStateService,
  FallbackTargetState,
  FallbackTransition,
  FallbackTransitionOptions,
  FallbackTransitionPromise,
} from './core-fallbacks.js';

export type {
  AssertNoCollisions,
  CollisionsOf,
  LineageOf,
  ParamArgs,
  ParamsOf,
  Register,
  RegisteredStates,
  RegisteredRouteTypes,
  RelativeRef,
  ResolvedParamsOf,
  StateGlob,
  StateName,
  StatesOf,
  TargetArgs,
  TypedRouteSnapshot,
  TypedStateService,
  UncheckedRef,
} from './registry.js';
