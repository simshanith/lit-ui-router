import type { Transition } from '@uirouter/core';
import type {
  RegisteredRouteTypes,
  TypedRouteSnapshot,
} from 'ui-router-registry';
import type {} from 'ui-router-registry/effect';
import type {} from 'ui-router-registry/signals';
import type { TypedRouteSnapshot as SignalsSnapshot } from 'ui-router-signals';

import type { Same } from '../../coreless/same.js';
import type {} from '../states.js';

// @ts-expect-error -- proves this program has no ui-router-effect: the directive is unused, and fails, once it resolves
export type Effect = import('ui-router-effect').RouteTypes;

type Undeclared = Transition | undefined;

// The entry's optional peer isn't installed, so nothing is declared and core's type stays.
export const undeclared: [
  Same<TypedRouteSnapshot['transition'], Undeclared>,
  Same<SignalsSnapshot['transition'], Undeclared>,
  Same<RegisteredRouteTypes['snapshots']['item']['transition'], Undeclared>,
] = [true, true, true];

declare function takesCore(transition: Transition | undefined): void;

export const target = (snapshot: SignalsSnapshot): string | undefined => {
  if (!snapshot.includes('item')) return undefined;

  takesCore(snapshot.transition);

  return snapshot.transition?.to().name;
};

// Declaration emit must be able to name what this infers.
export const transition = (snapshot: TypedRouteSnapshot) => snapshot.transition;

declare const narrowed: RegisteredRouteTypes['snapshots']['item'];

// @ts-expect-error -- no such member on the transition
export const misspelled: unknown = narrowed.transition?.enterin;
