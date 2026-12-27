export { RouterSignals, type RouterSignalsRouter } from './router-signals.js';

export type {
  RouterParam,
  RouterParams,
  RouterRejection,
  RouterStateDeclaration,
  RouterStateObject,
  RouterStateOrName,
  RouterTransition,
} from '@repo/router-types';

export { type RouteSnapshot, type SnapshotRouter } from '@repo/route-snapshot';

export {
  type RejectionOf,
  type TransitionOf,
  type TransitionStatusRouter,
} from '@repo/transition-status';

export { type RouteTypes, type TypedRouteSnapshot } from './route-types.js';

export { watchSelection } from './watch.js';
