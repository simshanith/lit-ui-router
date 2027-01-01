import type { Transition as CoreTransition } from '@uirouter/core';
import { Effect, SubscriptionRef } from 'effect';
import { routeRef, type TypedRouteSnapshot } from 'ui-router-effect';
import type { StatesOf } from 'ui-router-registry';
import type {} from 'ui-router-registry/effect';
import type { Transition, UIRouter } from 'ui-router-runtime';
import type {} from 'ui-router-runtime/resolves';

const states = [
  { name: 'stars', url: '/stars/:list' },
  { name: 'stars.star', url: '/:starId' },
  { name: 'astronaut', url: '/astronaut' },
] as const;

declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof states> {}
}

// Beside the registry's `snapshot`, which names core's Transition.
declare module 'ui-router-effect' {
  interface RouteTypes {
    transition: Transition;
  }
}

type Equal<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

declare const router: UIRouter;

const route = Effect.runSync(SubscriptionRef.get(routeRef(router)));

export const transition: Equal<
  (typeof route)['transition'],
  Transition | undefined
> = true;

export const name: 'stars' | 'stars.star' | 'astronaut' | undefined =
  route.current?.name;

// @ts-expect-error -- a misspelled state name
route.includes('strs');

// @ts-expect-error -- params aren't readable until the snapshot is narrowed
export const unnarrowed: keyof typeof route.params = 'starId';

type Members = keyof NonNullable<(typeof route)['transition']>;

// @ts-expect-error -- core's Transition has `entering`, the runtime's doesn't
export const coreOnly: Members = 'entering';

export const star = (snapshot: TypedRouteSnapshot) => {
  if (!snapshot.includes('stars.star')) return undefined;

  const starId: string = snapshot.params.starId;
  const active: 'stars.star' = snapshot.current.name;

  // The registry's `includes` narrows to core's Transition, so the two meet.
  const declared: Equal<
    (typeof snapshot)['transition'],
    (Transition & CoreTransition) | undefined
  > = true;

  // @ts-expect-error -- a param is a string, not a number
  const wrong: number = snapshot.params.starId;

  return { starId, active, declared, wrong };
};

export const parent = (snapshot: TypedRouteSnapshot) => {
  if (!snapshot.includes('stars')) return undefined;

  // @ts-expect-error -- a descendant's param isn't guaranteed at the ancestor
  const descendant: keyof typeof snapshot.params = 'starId';

  return {
    descendant,
    list: snapshot.params.list,
    star: snapshot.includes('stars.star') ? snapshot.params.starId : undefined,
  };
};
