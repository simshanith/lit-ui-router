import type {
  Rejection as CoreRejection,
  Transition as CoreTransition,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type {
  Rejection as RuntimeRejection,
  Transition as RuntimeTransition,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';

import type {
  RejectionOf,
  TransitionOf,
  TransitionStatusRouter,
} from '../transition-status.ts';

type Assignable<From, To> = [From] extends [To] ? true : false;

export const coreAssignable: Assignable<CoreRouter, TransitionStatusRouter> =
  true;

export const runtimeAssignable: Assignable<
  RuntimeRouter,
  TransitionStatusRouter
> = true;

export const coreTransitionInferred: Assignable<
  TransitionOf<CoreRouter>,
  CoreTransition
> = true;

export const coreRejectionInferred: Assignable<
  RejectionOf<TransitionOf<CoreRouter>>,
  CoreRejection
> = true;

export const runtimeTransitionInferred: Assignable<
  TransitionOf<RuntimeRouter>,
  RuntimeTransition
> = true;

export const runtimeRejectionInferred: Assignable<
  RejectionOf<TransitionOf<RuntimeRouter>>,
  RuntimeRejection
> = true;
