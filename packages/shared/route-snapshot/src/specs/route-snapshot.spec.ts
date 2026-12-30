import { describe, it, expect } from 'vitest';
import { memoryLocationPlugin, servicesPlugin, UIRouter } from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { memoryLocationPlugin as runtimeMemoryLocation } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { routerGo, testStates } from '@tools/lit-test-env/router.ts';
import type { RouterParam, RouterStateObject } from '@repo/router-types';
import { snapshotRoute, type SnapshotRouter } from '../route-snapshot.ts';

function createTestRouter(): UIRouter {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  // Copies: registration binds a declaration to one router, and specs share testStates.
  testStates.forEach((state) => router.stateRegistry.register({ ...state }));

  return router;
}

describe('snapshotRoute', () => {
  it('captures the current state, params and transition', async () => {
    const router = createTestRouter();
    await routerGo(router, 'b', { id: '1' });
    const route = snapshotRoute(router);

    expect(route.current?.name).toBe('b');
    expect(route.params.id).toBe('1');
    expect(route.transition?.to().name).toBe('b');
  });

  it('takes the transition it is given', async () => {
    const router = createTestRouter();
    await routerGo(router, 'a');
    const first = router.globals.successfulTransitions.peekTail();
    await routerGo(router, 'b', { id: '1' });

    expect(snapshotRoute(router, first).transition).toBe(first);
  });

  it('copies params instead of aliasing the live object', async () => {
    const router = createTestRouter();
    await routerGo(router, 'b', { id: '1' });
    const route = snapshotRoute(router);

    await routerGo(router, 'b', { id: '2' });

    expect(route.params.id).toBe('1');
    expect(route.params).not.toBe(router.globals.params);
  });
});

describe('RouteSnapshot.includes', () => {
  it('matches the active state, its ancestors, and globs', async () => {
    const router = createTestRouter();
    await routerGo(router, 'b.child', { id: '1' });
    const route = snapshotRoute(router);

    expect(route.includes('b.child')).toBe(true);
    expect(route.includes('b')).toBe(true);
    expect(route.includes('b.**')).toBe(true);
    expect(route.includes('a')).toBe(false);
    expect(route.includes('a.**')).toBe(false);
    expect(route.includes('nope')).toBe(false);
  });

  it('compares parameter values', async () => {
    const router = createTestRouter();
    await routerGo(router, 'b.child', { id: '1' });
    const route = snapshotRoute(router);

    expect(route.includes('b', { id: '1' })).toBe(true);
    expect(route.includes('b', { id: '2' })).toBe(false);
  });

  it('answers for the snapshot, not the router', async () => {
    const router = createTestRouter();
    await routerGo(router, 'a');
    const route = snapshotRoute(router);

    await routerGo(router, 'b', { id: '1' });

    expect(route.includes('a')).toBe(true);
    expect(route.includes('b')).toBe(false);
    expect(router.stateService.includes('b')).toBe(true);
  });

  it('matches globs and params on ui-router-runtime (#2697)', async () => {
    const router = new RuntimeRouter();
    router.plugin(runtimeMemoryLocation);
    router.plugin(urlRulesPlugin);
    testStates.forEach((state) => router.stateRegistry.register({ ...state }));

    await router.stateService.go('b.child', { id: '42' });
    const route = snapshotRoute(router);

    expect(route.current?.name).toBe('b.child');
    expect(route.params.id).toBe('42');
    expect(route.includes('b.child')).toBe(true);
    expect(route.includes('b.*')).toBe(true);
    expect(route.includes('b.**')).toBe(true);
    expect(route.includes('a.**')).toBe(false);
    expect(route.includes('b', { id: '42' })).toBe(true);
    expect(route.includes('b', { id: '99' })).toBe(false);

    router.dispose();
  });

  it('falls back to loose equality when a param omits both equals and type.equals', () => {
    const id: RouterParam = {
      id: 'id',
      type: { name: 'loose' },
      isOptional: false,
      dynamic: false,
      inherit: true,
      // Typing upper-cases, so only the supplied side typed (core's order) matches.
      value: (raw) => String(raw).toUpperCase(),
      validates: () => true,
    };

    const item: RouterStateObject = {
      name: 'item',
      includes: { item: true },
      get path() {
        return [item];
      },
      params: { id },
    };

    const router: SnapshotRouter = {
      globals: {
        $current: item,
        current: { name: 'item' },
        params: { id: 'ABC' },
        successfulTransitions: { peekTail: () => undefined },
      },
      stateRegistry: {
        matcher: {
          find: (name) => (name === 'item' ? item : undefined),
        },
      },
    };

    const route = snapshotRoute(router);
    expect(route.includes('item', { id: 'abc' })).toBe(true);
    expect(route.includes('item', { id: 'xyz' })).toBe(false);
  });
});

// Each case asserts the core answer too, so a core change surfaces here.
describe('RouteSnapshot.includes against @uirouter/core (#2738)', () => {
  const typedStates = [
    { name: 'list', url: '/list?{page:int}', params: { page: 1 } },
    { name: 'filter', url: '/filter?{query:json}' },
    { name: 'day', url: '/day/{on:date}' },
    { name: 'item', url: '/item/:id' },
  ];

  const typedRouter = (): UIRouter => {
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(memoryLocationPlugin);
    typedStates.forEach((state) => router.stateRegistry.register({ ...state }));

    return router;
  };

  const cases = [
    {
      title: 'an omitted param with a default',
      state: 'list',
      go: {},
      includes: { page: undefined },
    },
    {
      title: 'a json param supplied as its JSON string',
      state: 'filter',
      go: { query: { tag: 'a' } },
      includes: { query: '{"tag":"a"}' },
    },
    {
      title: 'a date param supplied as an ISO string',
      state: 'day',
      go: { on: new Date(2026, 11, 12) },
      includes: { on: '2026-12-12' },
    },
    {
      title: 'a plain string id',
      state: 'item',
      go: { id: '7' },
      includes: { id: '7' },
    },
  ];

  it.each(cases)('matches core for $title', async ({ state, go, includes }) => {
    const router = typedRouter();
    await router.stateService.go(state, go);
    const route = snapshotRoute(router);

    const core = router.stateService.includes(state, includes);

    expect(core).toBe(true);
    expect(route.includes(state, includes)).toBe(core);

    router.dispose();
  });
});

describe('RouteSnapshot.includes on a null date', () => {
  const DAY = new Date(2026, 11, 12);

  const throwingType = {
    pattern: /.*/,
    is: () => true,
    encode: String,
    decode: String,
    equals: () => {
      throw new TypeError('not comparable');
    },
  };

  // Null stands for 'all'.
  const nullIsAllType = {
    ...throwingType,
    equals: (left: string | null, right: string | null) =>
      (left ?? 'all') === (right ?? 'all'),
  };

  const states = [
    { name: 'day', params: { on: { type: 'date', value: null } } },
    { name: 'strict', params: { on: { type: 'strict', value: 'none' } } },
    { name: 'scope', params: { on: { type: 'scope', value: null } } },
  ];

  const cores = [
    {
      name: '@uirouter/core',
      create: () => {
        const router = new UIRouter();
        router.plugin(servicesPlugin);
        router.plugin(memoryLocationPlugin);
        router.urlService.config.type('strict', throwingType);
        router.urlService.config.type('scope', nullIsAllType);
        states.forEach((state) => router.stateRegistry.register({ ...state }));

        return router;
      },
    },
    {
      name: 'ui-router-runtime',
      create: () => {
        const router = new RuntimeRouter();
        router.plugin(runtimeMemoryLocation);
        router.plugin(urlRulesPlugin);
        router.urlService?.config.type('strict', throwingType);
        router.urlService?.config.type('scope', nullIsAllType);
        states.forEach((state) => router.stateRegistry.register({ ...state }));

        return router;
      },
    },
  ];

  describe.each(cores)('from $name', ({ create }) => {
    it.each([
      { title: 'null against null', at: null, asked: null, expected: true },
      { title: 'a date against null', at: null, asked: DAY, expected: false },
      { title: 'null against a date', at: DAY, asked: null, expected: false },
      { title: 'the same date', at: DAY, asked: DAY, expected: true },
    ])('answers for $title', async ({ at, asked, expected }) => {
      const router = create();
      await router.stateService.go('day', { on: at });

      const core = () => router.stateService.includes('day', { on: asked });

      // Both cores throw where this answers.
      if (at && asked) expect(core()).toBe(expected);
      else expect(core).toThrow(TypeError);

      expect(snapshotRoute(router).includes('day', { on: asked })).toBe(
        expected,
      );
      router.dispose();
    });

    it("keeps a custom type's own answer for null", async () => {
      const router = create();
      await router.stateService.go('scope');
      const route = snapshotRoute(router);

      for (const [on, expected] of [
        ['all', true],
        ['some', false],
      ] as const) {
        expect(router.stateService.includes('scope', { on })).toBe(expected);
        expect(route.includes('scope', { on })).toBe(expected);
      }

      router.dispose();
    });

    it("passes on the error of a custom type's equals, as the router does", async () => {
      const router = create();
      await router.stateService.go('strict');

      const asked = { on: 'some' };
      expect(() => router.stateService.includes('strict', asked)).toThrow(
        'not comparable',
      );
      expect(() => snapshotRoute(router).includes('strict', asked)).toThrow(
        'not comparable',
      );
      router.dispose();
    });
  });
});
