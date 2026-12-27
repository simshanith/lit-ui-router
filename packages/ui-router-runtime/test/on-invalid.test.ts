import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { onInvalidPlugin } from '../src/invalid-target.ts';
import { UIRouter } from '../src/router.ts';

// Without ./compat (#2636 C4): onInvalid() is the plugin's; a router without it rejects an unknown target straight away.
const routerWith = (...plugins: (typeof onInvalidPlugin)[]) => {
  const router = new UIRouter();
  router.stateService.defaultErrorHandler(() => undefined);
  router.stateRegistry.register({ name: 'home' });

  for (const plugin of plugins) router.plugin(plugin);

  return router;
};

describe('onInvalidPlugin', () => {
  it('leaves onInvalid() off a router without it', async () => {
    const { stateService } = routerWith();

    assert.equal('onInvalid' in stateService, false);
    await assert.rejects(stateService.transitionTo('nowhere'), {
      message: 'This transition is invalid',
      detail: "No such state 'nowhere'",
    });
  });

  it('runs the callbacks until one redirects', async () => {
    const router = routerWith(onInvalidPlugin);
    const { stateService } = router;
    const seen: string[] = [];

    const off = stateService.onInvalid((to, from) => {
      seen.push(`${from.name()} -> ${to.name()}`);
    });

    stateService.onInvalid(() => stateService.target('home'));

    assert.equal((await stateService.go('nowhere')).name, 'home');
    off();
    await stateService.go('elsewhere');
    assert.deepEqual(seen, [' -> nowhere']);
  });

  it('drops the callbacks when the router is disposed', async () => {
    const router = routerWith(onInvalidPlugin);
    let calls = 0;

    router.stateService.onInvalid(() => {
      calls++;
    });
    router.stateService.dispose();

    await assert.rejects(router.stateService.go('nowhere'));
    assert.equal(calls, 0);
  });
});
