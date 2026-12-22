import type {
  Param as CoreParam,
  Rejection as CoreRejection,
  StateDeclaration as CoreStateDeclaration,
  StateObject as CoreStateObject,
  Transition as CoreTransition,
} from '@uirouter/core';
import type {
  Param as FloorParam,
  Rejection as FloorRejection,
  StateDeclaration as FloorStateDeclaration,
  StateObject as FloorStateObject,
  Transition as FloorTransition,
} from '@uirouter/core-floor';

import type {
  RouterParam,
  RouterRejection,
  RouterStateDeclaration,
  RouterStateObject,
  RouterTransition,
} from '../router-types.ts';

type Assignable<From, To> = [From] extends [To] ? true : false;

// Core's objects fit the shapes; ui-router-runtime's test/structural holds its own to them, which would be a cycle here.
export const coreFits: [
  Assignable<CoreParam, RouterParam>,
  Assignable<CoreRejection, RouterRejection>,
  Assignable<CoreStateDeclaration, RouterStateDeclaration>,
  Assignable<CoreStateObject, RouterStateObject>,
  Assignable<CoreTransition, RouterTransition>,
] = [true, true, true, true, true];

export const floorFits: [
  Assignable<FloorParam, RouterParam>,
  Assignable<FloorRejection, RouterRejection>,
  Assignable<FloorStateDeclaration, RouterStateDeclaration>,
  Assignable<FloorStateObject, RouterStateObject>,
  Assignable<FloorTransition, RouterTransition>,
] = [true, true, true, true, true];

// A declaration stands where core takes one as an argument.
export const declarationIntoCore: Assignable<
  RouterStateDeclaration,
  CoreStateDeclaration
> = true;
