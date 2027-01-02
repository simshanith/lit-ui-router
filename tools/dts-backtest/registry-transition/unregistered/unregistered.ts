import type { TypedRouteSnapshot as EffectSnapshot } from 'ui-router-effect';
import type { TypedRouteSnapshot } from 'ui-router-registry';
import type {} from 'ui-router-registry/effect';
import type { Transition } from 'ui-router-runtime';

import type { Same } from '../../coreless/same.js';

declare module 'ui-router-effect' {
  interface RouteTypes {
    transition: Transition;
  }
}

// No state is registered, so `includes` takes any name and narrows to the same snapshot.
export const declared: [
  Same<EffectSnapshot['transition'], Transition | undefined>,
  Same<TypedRouteSnapshot['transition'], Transition | undefined>,
] = [true, true];

export const narrowed = (snapshot: EffectSnapshot) => {
  if (!snapshot.includes('anything')) return undefined;

  const transition: Same<typeof snapshot.transition, Transition | undefined> =
    true;

  // @ts-expect-error -- core's Transition has `entering`, the runtime's doesn't
  const coreOnly: unknown = snapshot.transition?.entering;

  return { coreOnly, transition };
};
