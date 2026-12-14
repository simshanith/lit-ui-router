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
  Param as RuntimeParam,
  Rejection as RuntimeRejection,
  StateDeclaration as RuntimeStateDeclaration,
  StateObject as RuntimeStateObject,
  Transition as RuntimeTransition,
} from 'ui-router-runtime';

import type {
  RouterParam,
  RouterRejection,
  RouterStateDeclaration,
  RouterStateObject,
  RouterTransition,
} from '../router-types.ts';

type Assignable<From, To> = [From] extends [To] ? true : false;

// Each core's objects fit the shapes, the headless runtime's without its ./compat methods.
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

export const runtimeFits: [
  Assignable<RuntimeParam, RouterParam>,
  Assignable<RuntimeRejection, RouterRejection>,
  Assignable<RuntimeStateDeclaration, RouterStateDeclaration>,
  Assignable<RuntimeStateObject, RouterStateObject>,
  Assignable<RuntimeTransition, RouterTransition>,
] = [true, true, true, true, true];

// A declaration stands where either core takes one as an argument.
export const declarationIntoCore: Assignable<
  RouterStateDeclaration,
  CoreStateDeclaration
> = true;

export const declarationIntoRuntime: Assignable<
  RouterStateDeclaration,
  RuntimeStateDeclaration
> = true;
