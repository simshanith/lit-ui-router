import type {
  Rejection as CoreRejection,
  Transition as CoreTransition,
  UIRouter as CoreRouter,
} from '@uirouter/core';

import type {
  RejectionOf,
  TransitionOf,
  TransitionStatusRouter,
} from '../transition-status.ts';

// ui-router-runtime's test/structural makes the same checks for its router, which would be a cycle here.
type Assignable<From, To> = [From] extends [To] ? true : false;

export const coreAssignable: Assignable<CoreRouter, TransitionStatusRouter> =
  true;

export const coreTransitionInferred: Assignable<
  TransitionOf<CoreRouter>,
  CoreTransition
> = true;

export const coreRejectionInferred: Assignable<
  RejectionOf<TransitionOf<CoreRouter>>,
  CoreRejection
> = true;
