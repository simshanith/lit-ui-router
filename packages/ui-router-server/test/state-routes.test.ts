import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { UIRouter } from '@uirouter/core';
import type { StateDeclaration, StateRule } from '@uirouter/core';

import { routesFromStates } from '../src/index.ts';
import type {
  ResponseState,
  RouteDeclaration,
  ServerRouterDeclarations,
  StateRoutes,
} from '../src/index.ts';
import { createServerRouter } from './server-router.ts';

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

class Profile {}

// The shared module: data only, the client spreads it into its states.
const states = [
  { name: 'home', url: '/', data: { title: 'Home' } },
  {
    name: 'item',
    url: '/items/:id',
    params: { id: { type: 'int' } },
    dynamic: true,
  },
  { name: 'legacy', url: '/old', redirectTo: 'home' },
  { name: 'badge', url: '/badge.svg', response: true },
  { name: 'admin', abstract: true },
  { name: 'admin.users', url: '/admin/users' },
  { name: 'mission', url: '/mission', abstract: true },
  { name: 'mission.log', url: '/log' },
  { name: 'notFound' },
] as const satisfies readonly StateDeclaration[];

const mounted = (strategy: 'matcher' | 'simulate') =>
  createServerRouter({
    mounts: {
      '/': {
        routes: routesFromStates(states),
        otherwise: { state: 'notFound' },
        config: { strict: false },
        strategy,
      },
    },
  });

describe('routesFromStates', () => {
  it('keeps the routing fields and data in order and drops the rest', () => {
    assert.deepEqual(routesFromStates(states), [
      { name: 'home', url: '/', data: { title: 'Home' } },
      { name: 'item', url: '/items/:id', params: { id: { type: 'int' } } },
      { name: 'legacy', url: '/old', redirectTo: 'home' },
      { name: 'badge', url: '/badge.svg', response: true },
      { name: 'admin', abstract: true },
      { name: 'admin.users', url: '/admin/users' },
      { name: 'mission', url: '/mission', abstract: true },
      { name: 'mission.log', url: '/log' },
      { name: 'notFound' },
    ]);
  });

  it('carries every RouteDeclaration field', () => {
    const route = {
      name: 'moved',
      parent: 'root',
      url: '/moved/{id}',
      abstract: false,
      params: { id: 1 },
      redirectTo: { state: 'home', params: { tab: 'a' } },
      redirectStatusCode: 308,
      delegate: 'api',
      response: true,
      data: { requiresAuth: true },
    } as const satisfies Required<RouteDeclaration>;

    assert.deepEqual(routesFromStates([route]), [route]);
  });

  for (const strategy of ['matcher', 'simulate'] as const)
    it(`serves the shared states on a ${strategy} mount`, async () => {
      const router = mounted(strategy);

      assert.deepEqual(await router.resolve('/items/3'), {
        kind: 'shell',
        mount: '/',
      });
      assert.deepEqual(await router.resolve('/old'), {
        kind: 'redirect',
        mount: '/',
        location: '/',
        status: 302,
      });
      assert.equal((await router.resolve('/badge.svg')).kind, 'response');
      assert.deepEqual(await router.resolve('/mission/log'), {
        kind: 'shell',
        mount: '/',
      });
      assert.deepEqual(await router.resolve('/mission'), {
        kind: 'shell',
        mount: '/',
        status: 404,
      });
      assert.deepEqual(await router.resolve('/nope'), {
        kind: 'shell',
        mount: '/',
        status: 404,
      });
    });

  it('matches the urls core registers from the same states', () => {
    const router = new UIRouter();

    for (const state of states) router.stateRegistry.register({ ...state });

    const served = routesFromStates(states)
      .filter(
        (route) => 'url' in route && !('abstract' in route && route.abstract),
      )
      .map((route) => route.name);

    // SAFETY: registering states adds only state rules.
    const registered = router.urlService.rules
      .rules()
      .map((rule) => (rule as StateRule).state.name);

    assert.deepEqual([...served].sort(), [...registered].sort());
    router.dispose();
  });

  it('rejects a redirectTo only the client can run', () => {
    const fn = { name: 'a', url: '/a', redirectTo: () => 'home' };
    const instance = { name: 'b', url: '/b', redirectTo: new Profile() };

    for (const state of [fn, instance])
      // SAFETY: a JS caller or a widened type reaches the runtime check.
      assert.throws(
        () => routesFromStates([state] as never),
        /only a state name or \{ state, params \} redirectTo can be served/,
      );
  });

  it('rejects a nameless state', () => {
    // SAFETY: a JS caller or a widened type reaches the runtime check.
    assert.throws(
      () => routesFromStates([{ url: '/' }] as never),
      /needs a name/,
    );
  });
});

// Type-level: literals and data carry into the router; client-only fields stay out.
type Decls = ServerRouterDeclarations<ReturnType<typeof mounted>>;

export const responseStates: Equal<ResponseState<Decls>, 'badge'> = true;

export const names: Equal<
  Decls['name'],
  | 'home'
  | 'item'
  | 'legacy'
  | 'badge'
  | 'admin'
  | 'admin.users'
  | 'mission'
  | 'mission.log'
  | 'notFound'
> = true;

export const keepsData: Equal<
  'data' extends keyof ReturnType<typeof routesFromStates<typeof states>>[0]
    ? true
    : false,
  true
> = true;

export const dropsClientFields: Equal<
  'dynamic' extends keyof ReturnType<typeof routesFromStates<typeof states>>[1]
    ? true
    : false,
  false
> = true;

interface NamedData {
  title?: string;
}

declare const dataStates: readonly [
  { readonly name: 'named'; readonly url: '/named'; readonly data: NamedData },
  { readonly name: 'unknown'; readonly data?: unknown },
];

type DataRoutes = ReturnType<typeof routesFromStates<typeof dataStates>>;

// @ts-expect-error StateRoutes doesn't name rows with such data
export type NamesAnyData = StateRoutes<typeof dataStates>;

export const namesFittingData: Equal<
  ReturnType<typeof routesFromStates<typeof states>>,
  StateRoutes<typeof states>
> = true;

export const fitsMount: DataRoutes extends readonly RouteDeclaration[]
  ? true
  : false = true;

export const keepsNamedData: Equal<
  DataRoutes[0]['data']['title'],
  string | undefined
> = true;

export const rejectsFunctionRedirect = () =>
  routesFromStates([
    // @ts-expect-error a function redirectTo needs the client router
    { name: 'a', url: '/a', redirectTo: () => 'home' },
  ]);
