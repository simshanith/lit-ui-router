import { Effect, SubscriptionRef } from 'effect';
import {
  go,
  readResolve,
  routeRef,
  snapshotRoute,
  type GoError,
  type RouteSnapshot,
  type TypedRouteSnapshot,
} from 'ui-router-effect';
import type { Transition, UIRouter } from 'ui-router-runtime';
import type {} from 'ui-router-runtime/resolves';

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

export const readonlyMember: Equal<
  Pick<typeof route, 'transition'>,
  { readonly transition: Transition | undefined }
> = true;

export const messages = route.transition?.injector().get<string[]>('messages');

declare const OpenStar: {
  readonly key: string;
  readonly Service: { readonly id: string };
  readonly Identifier: 'OpenStar';
};

export const star: { readonly id: string } | undefined =
  route.transition && readResolve(route.transition.injector(), OpenStar);

declare const undeclared: RouteSnapshot;

// @ts-expect-error -- what `transition` is with nothing declared
export const uncast: keyof NonNullable<(typeof undeclared)['transition']> =
  'injector';

export const isActive = route.transition?.isActive();

type Members = keyof NonNullable<(typeof route)['transition']>;

// @ts-expect-error -- the declared transition has no such member
export const misspelled: Members = 'injectr';

// @ts-expect-error -- core's Transition has `entering`, the runtime's doesn't
export const coreOnly: Members = 'entering';

// @ts-expect-error -- it is still undefined before the first transition
export const unguarded = route.transition.injector();

// The rest of the snapshot is as it was.
export const current: Equal<
  (typeof route)['current'],
  RouteSnapshot['current']
> = true;

export const params: Equal<(typeof route)['params'], RouteSnapshot['params']> =
  true;

export const included: boolean = route.includes('inbox.**', { id: '1' });

export const structural: RouteSnapshot = route;

export const navigation: Effect.Effect<TypedRouteSnapshot, GoError> = go(
  router,
  'inbox',
);

export const untyped: Equal<
  ReturnType<typeof snapshotRoute>,
  RouteSnapshot
> = true;

// Declaration emit must be able to name what these infer.
export const select = (snapshot: TypedRouteSnapshot) => snapshot;

export const settled = (snapshot: TypedRouteSnapshot) => snapshot.transition;
