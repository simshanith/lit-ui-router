// A `transition` the app adds to `ui-router-effect`'s `RouteTypes`, read by
// `ui-router-registry/effect`. `tsc --noEmit` is the assertion; nothing runs this file.
import { Effect, SubscriptionRef } from 'effect';
import { routeRef } from 'ui-router-effect';
import type { TypedRouteSnapshot as EffectSnapshot } from 'ui-router-effect';
import type { Transition, UIRouter } from 'ui-router-runtime';
import type {} from 'ui-router-runtime/resolves';
import type { TypedRouteSnapshot as SignalsSnapshot } from 'ui-router-signals';

import type {
  RegisteredRouteTypes,
  StatesOf,
  TypedRouteSnapshot,
} from '../../src/index.js';
import type {} from '../../src/effect.js';
import type {} from '../../src/signals.js';

declare const states: readonly [
  { readonly name: 'stars'; readonly url: '/stars/:list' },
  { readonly name: 'stars.star'; readonly url: '/:starId' },
];

declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof states> {}
}

declare module 'ui-router-effect' {
  interface RouteTypes {
    transition: Transition;
  }
}

/** Identity, which assignability can't show: core's `Transition` has the runtime's members. */
/* oxlint-disable typescript/no-unnecessary-type-parameters -- the one-use G defers both conditionals, so they compare by identity */
type Same<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;
/* oxlint-enable typescript/no-unnecessary-type-parameters */

type Declared = Transition | undefined;

export const declared: [
  Same<TypedRouteSnapshot['transition'], Declared>,
  Same<EffectSnapshot['transition'], Declared>,
  Same<SignalsSnapshot['transition'], Declared>,
  Same<RegisteredRouteTypes['snapshots']['stars']['transition'], Declared>,
] = [true, true, true, true];

declare const router: UIRouter;

const route = Effect.runSync(SubscriptionRef.get(routeRef(router)));

export const snapshot: TypedRouteSnapshot = route;

if (route.includes('stars')) {
  const narrowed: Same<typeof route.transition, Declared> = true;

  void narrowed;
  void route.transition?.injector().get<string>('title');

  // @ts-expect-error core's Transition has `entering`, the runtime's doesn't
  void route.transition?.entering;
}

if (route.includes('stars.star')) {
  const narrowed: Same<typeof route.transition, Declared> = true;
  const starId: string = route.params.starId;

  void [narrowed, starId];
}
