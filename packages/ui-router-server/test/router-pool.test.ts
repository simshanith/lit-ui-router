import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createRouterPool } from '../src/router-pool.ts';
import type { PooledRouter } from '../src/router-pool.ts';
import { POOL_MAX_IDLE } from '../src/server-router.ts';
import { readyHeadlessRouter } from '../src/headless-router.ts';
import { serverLocationPlugin } from '../src/location.ts';
import { createRouter } from './router-kind.ts';

const states = [
  { name: 'a', url: '/a', redirectTo: { state: 'b', params: { id: '1' } } },
  { name: 'b', url: '/b/:id' },
  {
    name: 'hang',
    url: '/hang',
    resolve: [{ token: 'never', resolveFn: () => new Promise(() => {}) }],
  },
  {
    name: 'boom',
    url: '/boom',
    resolve: [
      { token: 'boom', resolveFn: () => Promise.reject(new Error('boom')) },
    ],
  },
];

const build = () => {
  const router = createRouter();
  router.plugin(serverLocationPlugin);
  readyHeadlessRouter(router, {
    states,
    config: undefined,
    urlPattern: undefined,
  });

  return router;
};

const navigate = (pooled: PooledRouter, url: string): Promise<boolean> => {
  const settled = pooled.nextSettled();
  pooled.router.urlService.url(url);
  pooled.router.urlService.sync();

  return settled;
};

describe('createRouterPool', () => {
  it('hands concurrent check-outs distinct routers', () => {
    const pool = createRouterPool();
    const first = pool.checkOut(build);
    const second = pool.checkOut(build);

    assert.notEqual(first.router, second.router);
  });

  it('reuses a released router with fresh globals', async () => {
    const pool = createRouterPool();
    const router = build();
    const pooled = pool.checkOut(() => router);
    assert.equal(await navigate(pooled, '/b/7'), true);
    pooled.release();

    const reused = pool.checkOut(build);
    const { globals, stateRegistry } = router;

    assert.equal(reused, pooled);
    assert.equal(globals.$current, stateRegistry.root());
    assert.equal(globals.current, stateRegistry.root().self);
    assert.deepEqual(Object.keys(globals.params), []);
    assert.equal(globals.successfulTransitions.peekTail(), undefined);
    assert.equal(globals.transitionHistory.peekTail(), undefined);
  });

  it('drops a router released mid-transition', async () => {
    const pool = createRouterPool();
    const pooled = pool.checkOut(build);
    pooled.router.urlService.url('/hang');
    pooled.router.urlService.sync();
    // The transition starts after core's before-hooks, a microtask later.
    await Promise.resolve();
    assert.ok(pooled.router.globals.transition);
    pooled.release();

    assert.notEqual(pool.checkOut(build), pooled);
  });

  it('settles a redirect on its successor, not the redirected rejection', async () => {
    const pooled = createRouterPool().checkOut(build);

    assert.equal(await navigate(pooled, '/a'), true);
    assert.equal(pooled.router.globals.current.name, 'b');
  });

  it('settles a real failure as false and drops that router on release', async () => {
    const pool = createRouterPool();
    const pooled = pool.checkOut(build);

    assert.equal(await navigate(pooled, '/boom'), false);
    // Settled: nothing is mid-transition, so the failure alone drops it.
    await Promise.resolve();
    assert.equal(pooled.router.globals.transition, null);
    pooled.release();

    assert.notEqual(pool.checkOut(build), pooled);
  });

  it('warms idle routers up to the count, capped, and checks them out first', () => {
    const pool = createRouterPool();
    let builds = 0;

    const counted = () => {
      builds += 1;

      return build();
    };

    pool.warm(counted, 2);
    pool.warm(counted, 2);
    assert.equal(builds, 2);

    const first = pool.checkOut(counted);
    const second = pool.checkOut(counted);
    assert.notEqual(first, second);
    assert.equal(builds, 2);

    pool.checkOut(counted);
    assert.equal(builds, 3);

    pool.warm(counted, POOL_MAX_IDLE + 5);
    assert.equal(builds, 3 + POOL_MAX_IDLE);
  });

  it('warms a single-use pool, and drops each router on release', async () => {
    const pool = createRouterPool(true);
    const warmed = build();
    pool.warm(() => warmed, 1);

    const pooled = pool.checkOut(build);
    assert.equal(pooled.router, warmed);
    assert.equal(await navigate(pooled, '/b/7'), true);
    pooled.release();

    assert.notEqual(pool.checkOut(build), pooled);
  });
});
