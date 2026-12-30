import type { UIRouter } from '@uirouter/core';
import {
  routeRef,
  type HookMatchStateFn,
  type RouteSnapshot,
  type StateEffectHook,
} from 'ui-router-effect';
import { RouterStore } from 'ui-router-mobx';
import { RouterSignals } from 'ui-router-signals';

type Equal<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

declare const router: UIRouter;

// Every package accepts core's router whatever the app declares.
export const signals = RouterSignals.for(router);

export const store = RouterStore.for(router);

routeRef(router);

type Signal = ReturnType<(typeof signals)['current']['get']>;

type HookState = Parameters<StateEffectHook<never, never>>[1];

type CriterionState = NonNullable<Parameters<HookMatchStateFn>[0]>;

/** Whether every read of a state's `data` through a package has type `D`. */
export type ReadsAs<D> = [
  Equal<NonNullable<Signal>['data'], D | undefined>,
  Equal<NonNullable<(typeof store)['current']>['data'], D | undefined>,
  Equal<NonNullable<RouteSnapshot['current']>['data'], D | undefined>,
  Equal<HookState['data'], D | undefined>,
  // Untyped by design: declaration emit would print the slot's path in the criterion's inline type.
  Equal<CriterionState['data'], unknown>,
];

/** {@link ReadsAs} when every read does. */
export type AllTrue = [true, true, true, true, true];
