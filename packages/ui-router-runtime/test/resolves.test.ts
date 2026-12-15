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

  it('accepts an empty resolve without it, as core builds nothing', () => {
    const router = new UIRouter();

    router.stateRegistry.register({ name: 'emptyObject', resolve: {} });
    router.stateRegistry.register({ name: 'emptyArray', resolve: [] });
    assert.ok(router.stateRegistry.get('emptyArray'));
  });

  it('rejects an empty alias when its state registers, as core does', () => {
    const router = new UIRouter();
    router.plugin(resolvesPlugin);

    assert.throws(
      () =>
        router.stateRegistry.register({
          name: 'alias',
          // @ts-expect-error -- core's types omit the string alias form its builder accepts
          resolve: { a: '' },
        }),
      /^Error: Invalid resolve value/,
    );
  });

  it('keeps what a resolvables decorator built for states registered before it', () => {
    const router = new UIRouter();
    const { stateRegistry } = router;
    router.plugin(viewsPlugin);
    stateRegistry.decorator('resolvables', () => ['decorated']);
    stateRegistry.register({ name: 'early' });
    router.plugin(resolvesPlugin);

    assert.deepEqual(stateRegistry.get('early')?.$$state?.().resolvables, [
      'decorated',
    ]);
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
      // Angular's strictDi annotates a function with no parameters as needing nothing.
      router.stateRegistry.register({
        name: 'noParams',
        resolve: { one: () => 1 },
      });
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
