import { describe, it, expect } from 'vitest';
import type { UIRouter as CoreRouter } from '@uirouter/core';
import {
  memoryLocationPlugin,
  UIRouter,
  urlRulesPlugin,
} from 'ui-router-runtime/compat';

import { RouterSignals } from '../router-signals.js';
import { hold, routerGo, testStates, tick } from './test-utils.js';

// The reactive-mirror smoke check (#2636 R4): the mirror runs on the modular
// runtime in place of @uirouter/core, through the same router surface. The
// mirror reads core's members, such as StateObject.parameters(), which the
// runtime keeps on ./compat.

const runtimeRouter = (): CoreRouter => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin);
  router.plugin(urlRulesPlugin);
  testStates.forEach((state) => router.stateRegistry.register({ ...state }));

  // SAFETY: the runtime mirrors core's object model; the mirror reads only that surface.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime's router and core's share no declared type
  return router as unknown as CoreRouter;
};

describe('RouterSignals on ui-router-runtime', () => {
  it('mirrors each settled transition', async () => {
    const router = runtimeRouter();
    const signals = RouterSignals.for(router);

    await routerGo(router, 'b', { id: '42' });
    expect(signals.current.get()?.name).toBe('b');
    expect(signals.params.get().id).toBe('42');
    expect(signals.route.get().includes('b')).toBe(true);
    expect(signals.route.get().includes('a')).toBe(false);

    await routerGo(router, 'b.child');
    expect(signals.current.get()?.name).toBe('b.child');
    expect(signals.route.get().includes('b.**')).toBe(true);
  });

  // A known gap (#2697): core's Param.equals calls type.equals, which the runtime's param types may omit.
  // When #2697 lands, this throws nothing: assert includes() is true instead.
  it('throws matching params in includes() (#2697)', async () => {
    const router = runtimeRouter();
    const signals = RouterSignals.for(router);

    await routerGo(router, 'b', { id: '42' });
    expect(() => signals.route.get().includes('b', { id: '42' })).toThrow(
      new TypeError('param.type.equals is not a function'),
    );
  });

  it('tracks the pending transition until it settles', async () => {
    const router = runtimeRouter();
    const signals = RouterSignals.for(router);
    const release = hold(router, 'a');

    const going = router.stateService.go('a');
    await tick();
    expect(signals.pending.get()?.to().name).toBe('a');

    release();
    await going;
    await tick();
    expect(signals.pending.get()).toBeUndefined();
    expect(signals.current.get()?.name).toBe('a');
  });
});
