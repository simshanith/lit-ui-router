export { errorRef, pendingRef } from './transition-refs.js';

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
