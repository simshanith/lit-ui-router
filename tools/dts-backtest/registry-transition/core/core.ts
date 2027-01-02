import type { Transition, UIRouter } from '@uirouter/core';
import { Effect, SubscriptionRef } from 'effect';
import {
  routeRef,
  type TypedRouteSnapshot as EffectSnapshot,
} from 'ui-router-effect';
import type {
  RegisteredRouteTypes,
  TypedRouteSnapshot,
} from 'ui-router-registry';
import type {} from 'ui-router-registry/effect';

import type { Same } from '../../coreless/same.js';
import type {} from '../states.js';

// On a core router the declaration names what the registry already has.
declare module 'ui-router-effect' {
  interface RouteTypes {
    transition: Transition;
  }
}

type Declared = Transition | undefined;

declare const router: UIRouter;

const route = Effect.runSync(SubscriptionRef.get(routeRef(router)));

export const declared: [
  Same<(typeof route)['transition'], Declared>,
  Same<TypedRouteSnapshot['transition'], Declared>,
  Same<RegisteredRouteTypes['snapshots']['item']['transition'], Declared>,
] = [true, true, true];

export const entering = (snapshot: EffectSnapshot) =>
  snapshot.includes('item') ? snapshot.transition?.entering() : undefined;

export const fromEffect = (snapshot: EffectSnapshot): TypedRouteSnapshot =>
  snapshot;

export const toEffect = (snapshot: TypedRouteSnapshot): EffectSnapshot =>
  snapshot;

// @ts-expect-error -- no such member on the transition
export const misspelled: unknown = route.transition?.enterin;
