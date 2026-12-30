import type { StateDeclaration } from '@uirouter/core';
import type {
  RegisteredRouteTypes,
  TypedRouteSnapshot,
} from 'ui-router-registry';
import type {} from 'ui-router-registry/signals';
import type { RouterSignals } from 'ui-router-signals';

/** Identity, which `any` fails against every other type. */
export type Equal<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

// oxlint-disable-next-line typescript/no-explicit-any -- core's own type of `data`
export type Untyped = any;

type Current = NonNullable<TypedRouteSnapshot['current']>;

type SignalsCurrent = NonNullable<
  ReturnType<RouterSignals['route']['get']>['current']
>;

/** Whether a snapshot's `current.data` has type `D`, from the registry and through an adapter. */
export type ReadsAs<D> = [
  Equal<Current['data'], D | undefined>,
  Equal<SignalsCurrent['data'], D | undefined>,
];

/** Whether `current.data` has type `D` once `includes('item')` narrows the snapshot. */
export type NarrowsTo<D> = RegisteredRouteTypes['snapshots'] extends {
  item: infer S extends { current: { data?: unknown } };
}
  ? Equal<S['current']['data'], D | undefined>
  : false;

/** What a snapshot's `current` stands for wherever core takes a declaration. */
export const declaration = (
  snapshot: TypedRouteSnapshot,
): StateDeclaration | undefined => snapshot.current;

// Declaration emit must be able to name what these infer.
export const current = (snapshot: TypedRouteSnapshot) => snapshot.current;

// oxlint-disable-next-line typescript/no-unsafe-return -- `any` until an app declares the type
export const data = (snapshot: TypedRouteSnapshot) => snapshot.current?.data;
