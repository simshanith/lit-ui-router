export {
  abort,
  type HookOutcome,
  onBefore,
  onEnter,
  onError,
  onExit,
  onFinish,
  onRetain,
  onStart,
  onSuccess,
  redirect,
  type SettledEffectHook,
  type StateEffectHook,
  type TransitionAbort,
  type TransitionEffectHook,
  type TransitionRedirect,
} from './hooks.js';

export type {
  EffectResolveLiteral,
  EffectResolvePolicy,
  HookCriteria,
  HookCriterion,
  HookMatchStateFn,
  HookPathNode,
  HookRegistrationOptions,
  HookRouter,
  HookTargetState,
  HookTransition,
  HookTransitionOf,
  HookTransitionOptions,
  InjectorOf,
  ResolveInjector,
  ResolveLiteral,
  ResolveRequirementsOf,
  ResolveResolvable,
  ResolveRouter,
  ResolveTransition,
  ResolveTransitionOf,
} from './hook-types.js';

export {
  declaredResolves,
  effectResolve,
  type EffectResolveFn,
  resolve,
  type ResolveOptions,
} from './resolve.js';

export {
  provideResolve,
  type ProvideResolveOptions,
  readResolve,
  type ServiceKey,
} from './service-resolve.js';

export { causeOf } from './cause.js';

export { clearError, errorRef, pendingRef } from './transition-refs.js';

export {
  go,
  TransitionAborted,
  TransitionError,
  TransitionIgnored,
  TransitionInvalid,
  TransitionSuperseded,
  type GoOptions,
  type GoRouter,
  type GoTransition,
  type GoTransitionOptions,
  type GoTransitionPromise,
  type GoError,
  type GoErrorJson,
} from './navigation.js';

export type { Redaction } from '@repo/router-events/schema';

export { routeRef, type RouteRefRouter } from './route-ref.js';

export type {
  RouterParam,
  RouterParams,
  RouterRejection,
  RouterStateDeclaration,
  RouterStateObject,
  RouterStateOrName,
  RouterTransition,
} from '@repo/router-types';

export {
  type RouteSnapshot,
  type SnapshotRouter,
  snapshotRoute,
} from '@repo/route-snapshot';

export {
  type RejectionOf,
  type TransitionOf,
  type TransitionStatusRouter,
} from '@repo/transition-status';

export { type RouteTypes, type TypedRouteSnapshot } from './route-types.js';

export { stateScope, type StateScopeRouter } from './state-scope.js';
