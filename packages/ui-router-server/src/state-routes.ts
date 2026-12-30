/**
 * The bridge from an app's data-only state declarations to a mount's routes,
 * so the client states and the server table share one module.
 */

import type { RedirectTarget, RouteDeclaration } from './redirects.ts';

// The test's Required<RouteDeclaration> row fails until a new field is listed here.
const ROUTE_KEYS = [
  'name',
  'parent',
  'url',
  'abstract',
  'params',
  'redirectTo',
  'redirectStatusCode',
  'delegate',
  'response',
  'data',
] as const satisfies readonly (keyof RouteDeclaration)[];

// Data of any type: a named interface has no index signature, so it doesn't fit RouteDeclaration's.
type SharedState = {
  [K in keyof RouteDeclaration]: K extends 'data'
    ? unknown
    : RouteDeclaration[K];
};

// Fits object or `unknown` data to RouteDeclaration's; a string, number or null stays, and a mount rejects it.
type OpenData<R> = [R] extends [RouteDeclaration]
  ? unknown
  : [R] extends [{ data?: object }]
    ? Pick<RouteDeclaration, 'data'>
    : [{ data: unknown }] extends [Pick<R, Extract<keyof R, 'data'>>]
      ? Pick<RouteDeclaration, 'data'>
      : unknown;

/**
 * The routes {@link routesFromStates} returns: each state narrowed to its
 * {@link RouteDeclaration} fields. For states whose `data` is typed by a named
 * interface or is `unknown`, use `ReturnType<typeof routesFromStates<typeof states>>`.
 */
export type StateRoutes<S extends readonly RouteDeclaration[]> = {
  readonly [K in keyof S]: Pick<
    S[K],
    Extract<keyof S[K], keyof RouteDeclaration>
  >;
};

// StateRoutes for data of any type; widening StateRoutes itself breaks code that infers from it.
type SharedRoutes<S extends readonly SharedState[]> = {
  readonly [K in keyof S]: Pick<
    S[K],
    Extract<keyof S[K], keyof RouteDeclaration>
  > &
    OpenData<S[K]>;
};

// A string or a plain object; a function or TargetState has another prototype.
const DATA_PROTOTYPES: readonly unknown[] = [
  String.prototype,
  Object.prototype,
];

const isDataRedirect = (to: string | RedirectTarget): boolean => {
  const prototype: unknown = Object.getPrototypeOf(to);

  return DATA_PROTOTYPES.includes(prototype);
};

const toRoute = (state: SharedState): RouteDeclaration => {
  if (!state.name)
    throw new Error('A state declaration for a mount needs a name');

  if (state.redirectTo !== undefined && !isDataRedirect(state.redirectTo))
    throw new Error(
      `State '${state.name}': only a state name or { state, params } redirectTo can be served; a function or TargetState needs the client, or a setup hook on a 'simulate' mount`,
    );

  const route: RouteDeclaration = { name: state.name };

  for (const key of ROUTE_KEYS)
    if (state[key] !== undefined) Object.assign(route, { [key]: state[key] });

  return route;
};

/**
 * A mount's routes from the app's data-only state declarations: each state's
 * {@link RouteDeclaration} fields (`name`, `parent`, `url`, `abstract`, `params`,
 * `redirectTo`, `redirectStatusCode`, `delegate`, `response`, `data`), with
 * every other field (`component`, `resolve`, ...) dropped. Literal names
 * and markers carry through, so an `as const` module still types the router.
 * `data` rides along for a 'simulate' mount's
 * {@link index!MountConfig.setup | setup} hooks, whose criteria read it.
 *
 * Throws for a state whose routing a mount would get wrong: a nameless
 * state, or a function or `TargetState` `redirectTo`, which needs the client
 * or a `setup` hook on a 'simulate' mount. `otherwise` and url
 * config stay on the mount; hand the same
 * {@link url-config!RouterUrlConfig | url config} to `applyUrlConfig` on the
 * client.
 *
 * @example
 * ```ts
 * import type { StateDeclaration } from '@uirouter/core';
 * import { routesFromStates } from 'ui-router-server';
 * import type { MountConfig } from 'ui-router-server';
 *
 * // states.ts: data only, imported by the client states and vite.config.ts.
 * const states = [
 *   { name: 'home', url: '/' },
 *   { name: 'item', url: '/items/:id', data: { title: 'Item' } },
 *   { name: 'legacy', url: '/old', redirectTo: 'home' },
 *   { name: 'notFound' },
 * ] as const satisfies readonly StateDeclaration[];
 *
 * const mounts = {
 *   '/': { routes: routesFromStates(states), otherwise: { state: 'notFound' } },
 * } satisfies Record<string, MountConfig>;
 * ```
 */
export function routesFromStates<const S extends readonly SharedState[]>(
  states: S,
): SharedRoutes<S> {
  // SAFETY: toRoute copies each state's RouteDeclaration fields, in order.
  return states.map(toRoute) as SharedRoutes<S>;
}
