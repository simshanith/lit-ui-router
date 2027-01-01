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
import type {} from 'ui-router-registry/mobx';
import type {} from 'ui-router-registry/signals';
import type { RouterStore } from 'ui-router-mobx';
import type { Transition, UIRouter } from 'ui-router-runtime';
import type {} from 'ui-router-runtime/resolves';
import type { TypedRouteSnapshot as SignalsSnapshot } from 'ui-router-signals';

import type { Same } from '../../coreless/same.js';
import type {} from '../states.js';

declare module 'ui-router-effect' {
  interface RouteTypes {
    transition: Transition;
  }
}

type Declared = Transition | undefined;

type Snapshots = RegisteredRouteTypes['snapshots'];

declare const router: UIRouter;

const route = Effect.runSync(SubscriptionRef.get(routeRef(router)));

export const declared: [
  Same<(typeof route)['transition'], Declared>,
  Same<TypedRouteSnapshot['transition'], Declared>,
  Same<SignalsSnapshot['transition'], Declared>,
  Same<Snapshots['item']['transition'], Declared>,
  Same<Snapshots['item.edit']['transition'], Declared>,
] = [true, true, true, true, true];

// What ui-router-effect makes of a snapshot when it reads the same member itself.
type Retyped = Omit<TypedRouteSnapshot, 'transition'> & {
  readonly transition: Declared;
};

export const fromEffect = (snapshot: EffectSnapshot): TypedRouteSnapshot =>
  snapshot;

export const toEffect = (snapshot: TypedRouteSnapshot): EffectSnapshot =>
  snapshot;

export const fromRetyped = (snapshot: Retyped): TypedRouteSnapshot => snapshot;

export const toRetyped = (snapshot: TypedRouteSnapshot): Retyped => snapshot;

// The declared type holds after one narrowing, and after another inside it.
export const item = (snapshot: EffectSnapshot) => {
  if (!snapshot.includes('item')) return undefined;

  const transition: Same<typeof snapshot.transition, Declared> = true;
  const id: number = snapshot.params.id;

  if (!snapshot.includes('item.edit')) return { id, transition };

  const nested: Same<typeof snapshot.transition, Declared> = true;
  const name: 'item.edit' = snapshot.current.name;

  return { id, name, nested, transition };
};

export const storeId = (store: RouterStore) =>
  store.includes('item') ? store.params.id : undefined;

export const title = (snapshot: EffectSnapshot): string | undefined =>
  snapshot.includes('item')
    ? snapshot.transition?.injector().get<string>('title')
    : undefined;

// Core's Transition has these and the runtime's doesn't, so a read is `undefined` at run time.
type CoreOnly =
  | 'dynamic'
  | 'entering'
  | 'exiting'
  | 'is'
  | 'originalTransition'
  | 'paramsChanged'
  | 'retained'
  | 'views';

export const absent: Same<
  Extract<keyof NonNullable<Snapshots['item']['transition']>, CoreOnly>,
  never
> = true;

declare const narrowedItem: Snapshots['item'];

// @ts-expect-error -- no such member on the runtime's Transition
export const entering: unknown = narrowedItem.transition?.entering;

// Declaration emit must be able to name what these infer.
export const returned = (snapshot: TypedRouteSnapshot) => snapshot;

export const transition = (snapshot: TypedRouteSnapshot) => snapshot.transition;

export const narrowedTransition = (snapshot: EffectSnapshot) =>
  snapshot.includes('item') ? snapshot.transition : undefined;
