import type { Transition } from '@uirouter/core';
import type {
  ResolveTransition,
  TypedRouteSnapshot as EffectSnapshot,
} from 'ui-router-effect';
import type {
  RegisteredRouteTypes,
  TypedRouteSnapshot,
} from 'ui-router-registry';
import type {} from 'ui-router-registry/effect';

import type { Same } from '../../coreless/same.js';
import type {} from '../states.js';

// Neither router's class: the registry reads the member and never fills it, so an app's own type can't conflict.
declare module 'ui-router-effect' {
  interface RouteTypes {
    transition: ResolveTransition;
  }
}

type Declared = ResolveTransition | undefined;

export const declared: [
  Same<EffectSnapshot['transition'], Declared>,
  Same<TypedRouteSnapshot['transition'], Declared>,
  Same<RegisteredRouteTypes['snapshots']['item']['transition'], Declared>,
  Same<Declared, Transition | undefined>,
] = [true, true, true, false];

export const title = (snapshot: EffectSnapshot) =>
  snapshot.includes('item')
    ? snapshot.transition?.injector().get<string>('title')
    : undefined;
