/**
 * The status of the router's newest transition, in flight or failed, for a
 * progress bar or an error banner: one callback per change, with no reactive
 * library. `ui-router-signals`, `ui-router-mobx` and `ui-router-effect` run
 * the same tracker, on either core.
 *
 * @module transition-status
 */

export { trackTransitionStatus } from '@repo/transition-status';

export type {
  RejectionOf,
  TransitionOf,
  TransitionStatus,
  TransitionStatusRouter,
} from '@repo/transition-status';
