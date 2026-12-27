import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { lazyLoadPlugin } from '../src/lazy-load.ts';
import { UIRouter } from '../src/router.ts';
import type { StateDeclaration } from '../src/state-tree.ts';
import { viewsPlugin } from '../src/views.ts';
import { oracle } from './engine-router.ts';

const withPlugin = () => {
  const router = new UIRouter();
  router.plugin(lazyLoadPlugin);

  return router;
};

const names = (router: UIRouter) =>
  router.stateRegistry.get().map(({ name }) => name);

describe('lazyLoadPlugin', () => {
  it('keeps the first install', async () => {
    const router = withPlugin();
    const [installed] = router.getPlugin();
    let calls = 0;

    assert.equal(router.plugin(lazyLoadPlugin), installed);
    router.stateRegistry.register({
      name: 'a',
      lazyLoad: () => {
        calls++;

        return Promise.resolve({});
      },
    });
    await router.stateService.go('a');
    assert.equal(calls, 1);
    assert.equal(router.transitionService.getHooks('onBefore').length, 3);
  });

  it('takes everything back when disposed, and installs again', async () => {
    const router = withPlugin();
    router.stateRegistry.register({ name: 'early.**' });
    router.dispose(router.getPlugin('runtime.lazyLoad'));

    assert.equal('lazyLoad' in router.stateService, false);
    assert.equal(router.stateRegistry.get('early.child'), null);
    assert.throws(() => router.stateRegistry.register({ name: 'late.**' }), {
      message: /install lazyLoadPlugin/,
    });
    assert.equal(router.transitionService.getHooks('onBefore').length, 2);

    router.plugin(lazyLoadPlugin);
    assert.equal(router.stateRegistry.get('early.child')?.name, 'early.**');
    router.stateRegistry.register({ name: 'early' });
    assert.deepEqual(names(router), ['', 'early']);

    router.stateRegistry.register({
      name: 'late.**',
      lazyLoad: () => Promise.resolve({ states: [{ name: 'late' }] }),
    });
    await router.stateService.go('late');
    assert.equal(router.globals.current.name, 'late');
  });

  it('names every placeholder that matches a name, in development', (t) => {
    const error = t.mock.method(console, 'error', () => undefined);
    const router = withPlugin();
    router.stateRegistry.register({ name: 'a.**' });
    router.stateRegistry.register({ name: '**' });

    assert.equal(router.stateRegistry.get('a.b')?.name, 'a.**');
    assert.deepEqual(error.mock.calls[0].arguments, [
      'stateMatcher.find: Found multiple matches for a.b using glob: ',
      ['a.**', '**'],
    ]);
  });
});

// Core's state object inherits its declaration, so a builder's lazyLoad runs in place of the declared one.
const decorated = async (router: UIRouter) => {
  const lines: string[] = [];

  const loads = (label: string) => () => {
    lines.push(label);

    return Promise.resolve({});
  };

  router.stateRegistry.decorator('lazyLoad', (state) =>
    state.name === 'a' ? loads('built') : state.self.lazyLoad,
  );

  const a: StateDeclaration = { name: 'a', lazyLoad: loads('declared a') };
  const b: StateDeclaration = { name: 'b', lazyLoad: loads('declared b') };

  for (const state of [a, b]) router.stateRegistry.register(state);

  for (const name of ['a', 'b', 'a']) await router.stateService.go(name);
  lines.push(String('lazyLoad' in a), String('lazyLoad' in b));

  return lines;
};

describe('lazyLoad with a decorator', () => {
  it('runs the built function, as core does', async () => {
    const router = new UIRouter();
    router.plugin(viewsPlugin);
    router.plugin(lazyLoadPlugin);

    const expected = await decorated(oracle.create(true));

    assert.deepEqual(expected, ['built', 'declared b', 'false', 'false']);
    assert.deepEqual(await decorated(router), expected);
  });

  it('reads a lazyLoad the declaration gains later', async () => {
    const router = new UIRouter();
    router.plugin(viewsPlugin);
    router.plugin(lazyLoadPlugin);

    const calls: string[] = [];

    const state: StateDeclaration = {
      name: 'a',
      lazyLoad: () => Promise.reject(new Error('replaced')),
    };

    router.stateRegistry.register(state);
    state.lazyLoad = () => {
      calls.push('wrapped');

      return Promise.resolve({});
    };

    await router.stateService.go('a');
    assert.deepEqual(calls, ['wrapped']);
  });
});
