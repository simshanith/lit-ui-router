import { describe, it, expect } from 'vitest';
import { UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { RouterSignals } from '../router-signals.js';
import { testStates, tick } from './test-utils.js';

// The reactive-mirror smoke check (#2636 R4): the mirror runs on the modular
// runtime in place of @uirouter/core, through the same structural router surface.

const runtimeRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin);
  router.plugin(urlRulesPlugin);
  testStates.forEach((state) => router.stateRegistry.register({ ...state }));

  return router;
};

const holdRuntime = (router: UIRouter, state: string): (() => void) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  router.transitionService.onEnter({ entering: state }, () => held);

  return release;
};

describe('RouterSignals on ui-router-runtime', () => {
  it('mirrors each settled transition', async () => {
    const router = runtimeRouter();
    const signals = RouterSignals.for(router);

    await router.stateService.go('b', { id: '42' });
    expect(signals.current.get()?.name).toBe('b');
    expect(signals.params.get().id).toBe('42');
    expect(signals.route.get().includes('b')).toBe(true);
    expect(signals.route.get().includes('a')).toBe(false);

    await router.stateService.go('b.child');
    expect(signals.current.get()?.name).toBe('b.child');
    expect(signals.route.get().includes('b.**')).toBe(true);
  });

  it('matches params in includes()', async () => {
    const router = runtimeRouter();
    const signals = RouterSignals.for(router);

    await router.stateService.go('b', { id: '42' });
    expect(signals.route.get().includes('b', { id: '42' })).toBe(true);
    expect(signals.route.get().includes('b', { id: '99' })).toBe(false);
  });

  it('tracks the pending transition until it settles', async () => {
    const router = runtimeRouter();
    const signals = RouterSignals.for(router);
    const release = holdRuntime(router, 'a');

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
