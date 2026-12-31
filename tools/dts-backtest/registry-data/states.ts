import type { StatesOf } from 'ui-router-registry';

declare const states: readonly [
  { readonly name: 'home'; readonly url: '/home' },
  {
    readonly name: 'item';
    readonly url: '/item/{id:int}';
    readonly data: { readonly title: 'Item' };
  },
];

declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof states> {}
}
