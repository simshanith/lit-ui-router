// What an app's own declarations name where core isn't installed. The sibling packages export the
// shared types under their own names, and a barrel over both would clash.
export type {
  RouterParam as FallbackParam,
  RouterParams as FallbackParams,
  RouterRejection as FallbackRejection,
} from '@repo/router-types';

export type {
  FallbackHrefOptions,
  FallbackStateDeclaration,
  FallbackStateObject,
  FallbackStateOrName,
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
