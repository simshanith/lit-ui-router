import type {
  ParamsOf,
  RegisteredRouteTypes,
  TypedRouteSnapshot,
  TypedStateService,
} from 'ui-router-registry';
import type {
  RouterParams,
  RouterStateDeclaration,
  RouterStateObject,
  RouterTransition,
} from 'ui-router-signals';

import type { Same } from '../same.js';

interface ItemParams {
  id: number;
  tab?: string | readonly string[];
  '#'?: string | null;
}

type Item = RegisteredRouteTypes['snapshots']['item'];

// The structural types stand in for core's: one that read as `any` is identical to none of these.
export const registered: [
  Same<ParamsOf<'item'>, ItemParams>,
  Same<TypedStateService['current'], RouterStateDeclaration>,
  Same<TypedStateService['params'], RouterParams>,
  Same<ReturnType<TypedStateService['href']>, string>,
  Same<Awaited<ReturnType<TypedStateService['reload']>>, RouterStateObject>,
  Same<Awaited<ReturnType<TypedStateService['go']>>, RouterStateDeclaration>,
  Same<ReturnType<TypedStateService['target']>['name'], () => string>,
  Same<TypedRouteSnapshot['transition'], RouterTransition | undefined>,
  Same<TypedRouteSnapshot['params'], Readonly<Record<never, never>>>,
  Same<
    NonNullable<TypedRouteSnapshot['current']>['name'],
    'home' | 'item' | 'item.edit'
  >,
  Same<NonNullable<TypedRouteSnapshot['current']>['data'], unknown>,
  Same<Item['transition'], RouterTransition | undefined>,
  Same<Item['current']['name'], 'item' | 'item.edit'>,
  Same<Item['params']['id'], number>,
] = [
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
];

declare const service: TypedStateService;

declare const snapshot: TypedRouteSnapshot;

declare const declaration: RouterStateDeclaration;

void service.go('item', { id: 1 }, { location: 'replace' });

void service.go(declaration, { anything: 1 });

// @ts-expect-error -- a misspelled state name
void service.go('nope');

// @ts-expect-error -- a misspelled state name
void service.transitionTo('nope');

// @ts-expect-error -- a misspelled state name
service.target('nope');

// @ts-expect-error -- a misspelled state name
service.href('nope');

// @ts-expect-error -- a misspelled state name
void service.reload('nope');

// @ts-expect-error -- a misspelled state name
service.is('nope');

// @ts-expect-error -- a misspelled state name
service.includes('nope');

// @ts-expect-error -- a missing required param
void service.go('item');

// @ts-expect-error -- a param of the wrong type
void service.go('item', { id: 'one' });

// @ts-expect-error -- an unknown transition option
void service.go('home', {}, { nope: true });

// @ts-expect-error -- an unknown href option
service.href('home', {}, { nope: true });

// @ts-expect-error -- a misspelled state name
snapshot.includes('nope');

// @ts-expect-error -- no such member on the transition
export const member: unknown = snapshot.transition?.nope;

// Declaration emit must be able to name what these infer.
export const current = (route: TypedRouteSnapshot) => route.current;

export const transition = (route: TypedRouteSnapshot) => route.transition;

export const going = (router: TypedStateService) => router.go('home');

export const narrowed = (route: TypedRouteSnapshot) =>
  route.includes('item') ? route.params : undefined;
