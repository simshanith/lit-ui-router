import type { TypedRouteSnapshot as EffectSnapshot } from 'ui-router-effect';
import { RouterStore } from 'ui-router-mobx';
import type {
  FallbackTransition,
  RegisteredRouteTypes,
} from 'ui-router-registry';
import type {} from 'ui-router-registry/effect';
import type {} from 'ui-router-registry/mobx';
import type {} from 'ui-router-registry/signals';
import { UIRouter } from 'ui-router-runtime';
import {
  RouterSignals,
  type TypedRouteSnapshot as SignalsSnapshot,
} from 'ui-router-signals';

import type { Same } from '../same.js';

type Name = 'home' | 'item' | 'item.edit';

const router = new UIRouter();

const route = RouterSignals.for(router).route.get();

const store = RouterStore.for(router);

declare const effectRoute: EffectSnapshot;

export const filled: [
  Same<SignalsSnapshot, RegisteredRouteTypes['snapshot']>,
  Same<EffectSnapshot, RegisteredRouteTypes['snapshot']>,
  Same<typeof route.transition, FallbackTransition | undefined>,
  Same<typeof effectRoute.transition, FallbackTransition | undefined>,
  Same<NonNullable<typeof route.current>['name'], Name>,
  Same<NonNullable<typeof effectRoute.current>['name'], Name>,
  Same<NonNullable<typeof store.current>['name'], Name>,
] = [true, true, true, true, true, true, true];

export const signalsId: number | undefined = route.includes('item')
  ? route.params.id
  : undefined;

export const effectId: number | undefined = effectRoute.includes('item')
  ? effectRoute.params.id
  : undefined;

export const storeId: number | undefined = store.includes('item')
  ? store.params.id
  : undefined;

// @ts-expect-error -- a misspelled state name
route.includes('nope');

// @ts-expect-error -- a misspelled state name
effectRoute.includes('nope');

// @ts-expect-error -- a misspelled state name
store.includes('nope');

// What the runtime's objects have at run time.
export const url: string | null | undefined = route.current?.url;

export const active: boolean | undefined = route.transition?.isActive();

// @ts-expect-error -- undeclared `data` is `unknown`, as on the runtime
export const title: unknown = route.current?.data?.title;

// @ts-expect-error -- no such member on the declaration
export const declarationMember: unknown = effectRoute.current?.nope;

// @ts-expect-error -- no such member on the transition
export const transitionMember: unknown = route.transition?.nope;
