import { describe, expect, it } from 'vitest';
import { UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { RouterSignals } from '../router-signals.js';
import { createTestRouter } from './test-utils.js';

const DAY = new Date(2026, 11, 12);

const cores = [
  { name: '@uirouter/core', create: () => createTestRouter() },
  {
    name: 'ui-router-runtime',
    create: () => {
      const router = new UIRouter();
      router.plugin(memoryLocationPlugin);
      router.plugin(urlRulesPlugin);

      return router;
    },
  },
];

describe.each(cores)('route.includes() on $name', ({ create }) => {
  it('compares a null date param instead of throwing', async () => {
    const router = create();
    const signals = RouterSignals.for(router);
    router.stateRegistry.register({ name: 'home' });
    router.stateRegistry.register({
      name: 'day',
      params: { on: { type: 'date', value: null } },
    });

    await router.stateService.go('day');
    expect(signals.route.get().includes('day', { on: null })).toBe(true);
    expect(signals.route.get().includes('day', { on: DAY })).toBe(false);

    // By way of another state: the router can't compare the two values either.
    await router.stateService.go('home');
    await router.stateService.go('day', { on: DAY });
    expect(signals.route.get().includes('day', { on: null })).toBe(false);
    expect(signals.route.get().includes('day', { on: DAY })).toBe(true);

    router.dispose();
  });
});
