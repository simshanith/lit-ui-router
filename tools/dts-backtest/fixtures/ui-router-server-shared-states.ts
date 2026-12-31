// routesFromStates takes states whose data is a named interface or unknown, and types the routes from them.
import type { StateDeclaration as CoreDeclaration } from '@uirouter/core';
import type { StatesOf } from 'ui-router-registry';
import type { StateDeclaration } from 'ui-router-runtime';
import {
  createServerRouter,
  routesFromStates,
  type MountConfig,
  type RouteDeclaration,
  type ServerRouterDeclarations,
  type StateRoutes,
} from 'ui-router-server';

// False for an `any` too.
type Equal<A, B> = 0 extends 1 & A
  ? false
  : [A, B] extends [B, A]
    ? true
    : false;

// True for the identical type alone: `Equal` misses an added index signature.
type Same<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

interface AppData {
  title?: string;
  requiresAuth?: boolean;
}

declare const appData: AppData;

declare const unknownData: StateDeclaration['data'];

const states = [
  { name: 'home', url: '/', data: appData },
  { name: 'item', url: '/items/:id', params: { id: 1 }, data: unknownData },
  { name: 'inline', url: '/inline', data: { title: 'Inline' } },
  { name: 'notFound' },
] as const satisfies readonly StateDeclaration[];

const routes = routesFromStates(states);

const router = createServerRouter({
  mounts: { '/': { routes, otherwise: { state: 'notFound' } } },
});

export const names: Equal<
  ServerRouterDeclarations<typeof router>['name'],
  'home' | 'item' | 'inline' | 'notFound'
> = true;

export const literals: [
  Equal<(typeof routes)[1]['url'], '/items/:id'>,
  Equal<(typeof routes)[1]['params'], { readonly id: 1 }>,
] = [true, true];

export const dataReads: [
  Equal<(typeof routes)[0]['data']['title'], string | undefined>,
  Equal<(typeof routes)[1]['data'], RouteDeclaration['data']>,
  Equal<(typeof routes)[2]['data'], { readonly title: 'Inline' }>,
] = [true, true, true];

// A row whose data already fits a mount keeps its type untouched.
type InlineRow = Pick<(typeof states)[2], 'name' | 'url' | 'data'>;

export const inlineRow: Same<(typeof routes)[2], InlineRow> = true;

// @ts-expect-error a misspelt field on such a row
export type MisspeltInline = (typeof routes)[2]['data']['titel'];

// The limit: on a row typed by an interface, a misspelt field reads as `unknown`.
export const misspeltNamed = routes[0].data.titel;

export const misspeltIsUnknown: Same<typeof misspeltNamed, unknown> = true;

// Core's declaration and the registry's table, with an optional data field too.
const coreStates = [
  { name: 'home', url: '/', data: appData },
] as const satisfies readonly CoreDeclaration[];

declare const optionalStates: readonly [
  { readonly name: 'a'; readonly url: '/a'; readonly data?: AppData },
  { readonly name: 'b'; readonly data?: unknown },
];

type Registered = StatesOf<typeof states>;

declare const registeredStates: readonly Registered[keyof Registered][];

export const accepted: (readonly RouteDeclaration[])[] = [
  routesFromStates(coreStates),
  routesFromStates(optionalStates),
  routesFromStates(registeredStates),
];

// Data that is no object still reaches no mount.
const nullable = routesFromStates([{ name: 'a', url: '/a', data: null }]);

// @ts-expect-error null data
export const rejected: readonly RouteDeclaration[] = nullable;

// A wrapper generic over the rows still hands them to a mount.
export const wrapped = <const S extends readonly RouteDeclaration[]>(
  rows: S,
): MountConfig<StateRoutes<S>> => ({ routes: routesFromStates(rows) });

// Rebuilding the data type breaks the first of these; an overload breaks the second.
export const wrappedRow = <R extends RouteDeclaration>(
  row: R,
): Pick<R, Extract<keyof R, keyof RouteDeclaration>> =>
  routesFromStates([row])[0];

export const asFunction: (
  rows: readonly RouteDeclaration[],
) => readonly RouteDeclaration[] = routesFromStates;

export type MountOf<T> =
  T extends StateRoutes<infer S> ? MountConfig<S> : never;

export type TitleOf<T> =
  T extends StateRoutes<infer S>
    ? NonNullable<S[number]['data']>['title']
    : never;

export const asStateRoutes = <const S extends readonly RouteDeclaration[]>(
  rows: S,
): StateRoutes<S> => rows;

// Each of these compiled before the parameter took any data, and no longer does.
type Rows = Parameters<typeof routesFromStates>[0];

declare const parameterRows: Rows;

// @ts-expect-error the parameter's rows as RouteDeclarations
export const rowsAsRoutes: readonly RouteDeclaration[] = parameterRows;

// @ts-expect-error a field of the parameter's data
export type ParameterTitle = NonNullable<Rows[number]['data']>['title'];

export const fieldOf = <
  R extends RouteDeclaration,
  K extends Extract<keyof R, keyof RouteDeclaration>,
>(
  row: R,
  key: K,
): R[K] =>
  // @ts-expect-error a generic field of a generic row
  routesFromStates([row])[0][key];

// The rewrite of it that compiles.
export const fieldAs = <
  R extends RouteDeclaration,
  K extends Extract<keyof R, keyof RouteDeclaration>,
>(
  row: R,
  key: K,
): R[K] =>
  // SAFETY: a returned row keeps the type of each field it keeps.
  routesFromStates([row])[0][key] as R[K];

const narrower = <const S extends readonly RouteDeclaration[]>(
  rows: S,
): StateRoutes<S> => routesFromStates(rows);

// @ts-expect-error a narrower function as the function's type
export const typedStub: typeof routesFromStates = narrower;

export class Build {
  toRoutes = routesFromStates;
}

export class NarrowerBuild extends Build {
  // @ts-expect-error a narrower function as an override
  override toRoutes = narrower;
}

declare const stubOf: <F>(target: F) => { returns: (stub: F) => void };

// @ts-expect-error a narrower function through a stub helper
stubOf(routesFromStates).returns(narrower);

let build = routesFromStates;

// @ts-expect-error a narrower function assigned to a variable
build = narrower;

export { build };

// An unused `@ts-expect-error` over this call is an error too.
export const interfaceRow = routesFromStates([{ name: 'a', data: appData }]);
