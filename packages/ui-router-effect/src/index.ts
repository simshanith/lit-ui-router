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
  HookRouter,
  HookTransition,
  HookTransitionOf,
  InjectorOf,
  ResolveRouter,
  ResolveTransition,
  ResolveTransitionOf,
  RouterCustomAsyncPolicy,
  RouterHookMatchCriteria,
  RouterHookMatchCriterion,
  RouterHookMatchStateFn,
  RouterHookRegOptions,
  RouterHookResult,
  RouterInjector,
  RouterPathNode,
  RouterPolicyAsync,
  RouterPolicyWhen,
  RouterResolvable,
  RouterResolvableLiteral,
  RouterResolveContext,
  RouterResolvePolicy,
  RouterTargetState,
  RouterTransitionOptions,
} from './hook-types.js';

export {
  type EffectResolveFn,
  resolve,
  type ResolveOptions,
} from './resolve.js';

export { errorRef, pendingRef } from './transition-refs.js';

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
