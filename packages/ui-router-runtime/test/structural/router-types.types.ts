import type {
  RouterParam,
  RouterRejection,
  RouterStateDeclaration,
  RouterStateObject,
  RouterTransition,
} from '@repo/router-types';
import type {
  Param,
  Rejection,
  StateDeclaration,
  StateObject,
  Transition,
  UIRouter,
} from 'ui-router-runtime';
import type {
  RejectionOf,
  TransitionOf,
  TransitionStatusRouter,
} from 'ui-router-runtime/transition-status';

type Assignable<From, To> = [From] extends [To] ? true : false;

// The headless objects fit the shapes both cores share, without the ./compat methods.
export const fits: [
  Assignable<Param, RouterParam>,
  Assignable<Rejection, RouterRejection>,
  Assignable<StateDeclaration, RouterStateDeclaration>,
  Assignable<StateObject, RouterStateObject>,
  Assignable<Transition, RouterTransition>,
  Assignable<UIRouter, TransitionStatusRouter>,
] = [true, true, true, true, true, true];

// A structural declaration stands where the runtime takes one as an argument.
export const declarationIn: Assignable<
  RouterStateDeclaration,
  StateDeclaration
> = true;

export const transitionInferred: Assignable<
  TransitionOf<UIRouter>,
  Transition
> = true;

export const rejectionInferred: Assignable<
  RejectionOf<TransitionOf<UIRouter>>,
  Rejection
> = true;
