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
      value: (raw) => raw,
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
        params: { id: 42 },
        successfulTransitions: { peekTail: () => undefined },
      },
      stateRegistry: {
        matcher: {
          find: (name) => (name === 'item' ? item : undefined),
        },
      },
    };

    const route = snapshotRoute(router);
    expect(route.includes('item', { id: '42' })).toBe(true);
    expect(route.includes('item', { id: '7' })).toBe(false);
  });
});
