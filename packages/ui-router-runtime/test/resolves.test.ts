import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { resolvesPlugin, services } from '../src/resolves.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import { viewsPlugin } from '../src/views.ts';

// The runtime's own resolves behaviour: what the plugin installs and removes; parity with core is in resolves.differential.test.ts.

const declaresResolve = {
  name: 'user',
  resolve: { user: () => ({ id: 1 }) },
};

describe('resolvesPlugin', () => {
  it('leaves a router without it throwing for a state that declares resolve', () => {
    const router = new UIRouter();

    assert.throws(() => router.stateRegistry.register(declaresResolve), {
      message:
        "State 'user' declares resolve, but the resolves plugin is not installed: install resolvesPlugin from ui-router-runtime/resolves",
    });
    assert.equal(router.stateRegistry.get('user'), null);
    assert.equal('injector' in router.transitionService, false);
  });

  it('builds resolvables for the states registered before it installs', async () => {
    const router = new UIRouter();
    router.stateRegistry.register({ name: 'early' });
    router.plugin(resolvesPlugin);
    router.stateRegistry.register({
      name: 'early.child',
      resolve: { value: () => 'child' },
    });

    await router.stateService.go('early.child');

    const trans = router.globals.successfulTransitions.peekTail()!;

    assert.equal(trans.injector().get('value'), 'child');
    assert.deepEqual(router.stateRegistry.root().resolvables, []);
  });

  it('returns the installed plugin when installed again', () => {
    const router = new UIRouter();
    const first = router.plugin(resolvesPlugin);

    assert.equal(router.plugin(resolvesPlugin), first);
    assert.equal(first.services, services);
  });

  it('sets strictDi from its options', () => {
    const router = new UIRouter();

    try {
      router.plugin(resolvesPlugin, { strictDi: true });

      assert.equal(services.$injector.strictDi, true);
      assert.throws(
        () =>
          router.stateRegistry.register({
            name: 'inferred',
            resolve: { one: (two: number) => two },
          }),
        {
          message:
            'one is not using explicit annotation and cannot be invoked in strict mode',
        },
      );
    } finally {
      services.$injector.strictDi = false;
    }
  });

  it('works under url rules and views, in either install order', async () => {
    const resolves = (router: UIRouter) => router.plugin(resolvesPlugin);
    const rules = (router: UIRouter) => router.plugin(urlRulesPlugin);
    const views = (router: UIRouter) => router.plugin(viewsPlugin);

    for (const order of [
      [resolves, rules, views],
      [views, rules, resolves],
    ]) {
      const router = new UIRouter();

      for (const install of order) install(router);

      router.stateRegistry.register({
        name: 'app',
        url: '/app',
        resolve: { value: () => 'resolved' },
      });

      await router.stateService.go('app');

      assert.equal(
        router.globals.successfulTransitions
          .peekTail()!
          .injector()
          .get('value'),
        'resolved',
      );
      assert.equal(router.stateService.href('app'), '/app');
    }
  });

  it('puts the no-plugin throw and the resolve hooks back when disposed', async () => {
    const router = new UIRouter();
    const plugin = router.plugin(resolvesPlugin);
    const onStart = router.transitionService.getHooks('onStart').length;

    router.dispose(plugin);

    assert.equal(router.transitionService.getHooks('onStart').length, onStart);
    assert.throws(() => router.stateRegistry.register(declaresResolve), {
      message: /declares resolve/,
    });

    router.stateRegistry.register({ name: 'plain' });

    assert.equal((await router.stateService.go('plain')).name, 'plain');
  });
});
