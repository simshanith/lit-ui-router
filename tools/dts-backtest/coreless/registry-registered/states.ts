import type { AssertNoCollisions, StatesOf } from 'ui-router-registry/runtime';

declare const states: readonly [
  { readonly name: 'home'; readonly url: '/home' },
  { readonly name: 'item'; readonly url: '/item/{id:int}?tab' },
  { readonly name: 'item.edit'; readonly url: '/edit' },
];

// The registry's root is what an app augments, on either router.
declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof states> {}
}

export type States = AssertNoCollisions<typeof states>;
