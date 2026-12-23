import { UIRouter, type StateService } from 'ui-router-runtime';
import type { TypedStateService } from 'ui-router-registry/runtime';

declare const states: readonly [
  { readonly name: 'home'; readonly url: '/home' },
  { readonly name: 'item'; readonly url: '/item/{id:int}?tab' },
];

// Nothing here imports the root, so the entry has to load it for this to resolve.
declare module 'ui-router-registry' {
  interface Register {
    states: (typeof states)[number];
  }
}

const stateService: TypedStateService = new UIRouter().stateService;

export const service: StateService = stateService;

export const href: string | null = stateService.href('item', { id: 2 });

export const active: boolean | undefined = stateService.includes('item.**');

export class TypedUIRouter extends UIRouter {
  declare stateService: TypedStateService;
}

export const router: UIRouter = new TypedUIRouter();

// @ts-expect-error a misspelled state name
export const misspelled: string | null = stateService.href('itme');
