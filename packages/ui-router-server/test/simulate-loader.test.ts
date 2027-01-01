import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createServerRouter } from '../src/index.ts';
import type { MountConfig, SimulateLoader } from '../src/index.ts';
import * as strategy from '../src/strategies-simulate.ts';
import { createRuntimeServerRouter } from './router-kind.ts';

const app: MountConfig = {
  routes: [
    { name: 'home', url: '' },
    { name: 'contacts', url: '/contacts' },
    { name: 'legacy', url: '/legacy', redirectTo: 'contacts' },
  ],
};

const MISSING =
  "the 'simulate' strategy needs a loader: createServerRouter({ mounts, simulate: () => import('ui-router-server/strategies/simulate') })";

// A loader that counts its calls, as a bundler's import() would run them.
interface CountedLoader {
  load: SimulateLoader;
  calls: () => number;
}

const counted = (): CountedLoader => {
  let calls = 0;

  return {
    load: () => {
      calls += 1;

      return Promise.resolve(strategy);
    },
    calls: () => calls,
  };
};

describe('createServerRouter simulate loader', () => {
  it('throws at construction for a simulate mount without one, naming the fix', () => {
    assert.throws(
      () =>
        createServerRouter({
          mounts: { '/app': app, '/sim': { ...app, strategy: 'simulate' } },
        }),
      { message: `Mount '/sim': ${MISSING}` },
    );
  });

  it('names the base-stripped mount under a base', () => {
    assert.throws(
      () =>
        createServerRouter({
          base: '/site/',
          mounts: { '/site/sim': { ...app, strategy: 'simulate' } },
        }),
      { message: `Mount '/sim': ${MISSING}` },
    );
  });

  it('never calls the loader for a matcher-only config', async () => {
    const { load, calls } = counted();

    const router = createServerRouter({
      mounts: { '/app': app },
      simulate: load,
    });

    assert.deepEqual(await router.resolve('/app/legacy'), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/contacts',
      status: 302,
    });
    assert.equal(calls(), 0);
  });

  it('calls the loader once at construction, and answers as the matcher strategy does', async () => {
    const { load, calls } = counted();

    const router = createServerRouter({
      mounts: { '/app': app, '/sim': { ...app, strategy: 'simulate' } },
      simulate: load,
    });

    assert.equal(calls(), 1);

    for (const path of ['', '/contacts', '/legacy', '/nope']) {
      const matched = JSON.stringify(await router.resolve(`/app${path}`));

      assert.deepEqual(
        await router.resolve(`/sim${path}`),
        JSON.parse(matched.replaceAll('/app', '/sim')),
        path,
      );
    }

    assert.equal(calls(), 1);
  });

  it('throws a TypeError at construction when simulate is not a function', () => {
    assert.throws(
      () =>
        createServerRouter({
          mounts: { '/sim': { ...app, strategy: 'simulate' } },
          // @ts-expect-error -- a JS caller can pass the module instead of a loader.
          simulate: strategy,
        }),
      {
        name: 'TypeError',
        message:
          "createServerRouter: simulate must be a loader function: simulate: () => import('ui-router-server/strategies/simulate')",
      },
    );
  });

  it('rejects resolve on a simulate mount when the loader resolves to another module', async () => {
    const router = createServerRouter({
      mounts: { '/app': app, '/sim': { ...app, strategy: 'simulate' } },
      // @ts-expect-error -- ui-router-server/headless, say, has no simulateStrategy.
      simulate: () => Promise.resolve({ createHeadlessRouter: () => null }),
    });

    await assert.rejects(router.resolve('/sim/contacts'), {
      name: 'TypeError',
      message:
        "createServerRouter: the simulate loader resolved to a module without ui-router-server/strategies/simulate's simulateStrategy: simulate: () => import('ui-router-server/strategies/simulate')",
    });
  });

  it('serves from the simulate-runtime module as from the simulate one', async () => {
    const answers = async (simulate: SimulateLoader) => {
      const router = createServerRouter({
        mounts: { '/sim': { ...app, strategy: 'simulate' } },
        simulate,
      });

      return Promise.all(
        ['', '/contacts', '/legacy', '/nope'].map((path) =>
          router.resolve(`/sim${path}`),
        ),
      );
    };

    const onRuntime = await answers(
      () => import('../src/strategies-simulate-runtime.ts'),
    );

    assert.deepEqual(onRuntime, await answers(counted().load));
    assert.deepEqual(onRuntime[2], {
      kind: 'redirect',
      mount: '/sim',
      location: '/sim/contacts',
      status: 302,
    });
  });

  // Every strategy entry: the mount's routes compile before the loader runs.
  for (const [entry, load] of Object.entries({
    simulate: () => import('../src/strategies-simulate.ts'),
    'simulate-runtime': () => import('../src/strategies-simulate-runtime.ts'),
  } satisfies Record<string, SimulateLoader>))
    it(`throws at construction for config.types and for a future state, on ${entry}`, () => {
      const build = (mount: Partial<MountConfig>) => () =>
        createServerRouter({
          mounts: { '/sim': { ...app, strategy: 'simulate', ...mount } },
          simulate: load,
        });

      assert.throws(build({ config: { types: {} } }), {
        message: /^Mount '\/sim': config\.types needs the 'matcher' strategy/,
      });
      assert.throws(
        build({ routes: [...app.routes, { name: 'later.**', url: '/later' }] }),
        { message: "Route 'later.**' has no ancestor 'later'" },
      );
    });

  it('names createSimulateStrategy when the loader resolves to the simulate-router module', async () => {
    const router = createServerRouter({
      mounts: { '/sim': { ...app, strategy: 'simulate' } },
      // @ts-expect-error -- the module makes a simulateStrategy and exports none.
      simulate: () => import('../src/strategies-simulate-router.ts'),
    });

    await assert.rejects(router.resolve('/sim/contacts'), {
      name: 'TypeError',
      message:
        'createServerRouter: the simulate loader resolved to ui-router-server/strategies/simulate-router itself; resolve it to { simulateStrategy: createSimulateStrategy(createRouter) }',
    });
  });

  it("serves from a module that exports its own strategy beside the entry's createSimulateStrategy", async () => {
    const router = createServerRouter({
      mounts: { '/sim': { ...app, strategy: 'simulate' } },
      simulate: async () => {
        const { createSimulateStrategy } =
          await import('../src/strategies-simulate-router.ts');

        return {
          simulateStrategy: createSimulateStrategy(createRuntimeServerRouter),
          createSimulateStrategy,
        };
      },
    });

    assert.deepEqual(await router.resolve('/sim/contacts'), {
      kind: 'shell',
      mount: '/sim',
    });
  });

  it('rejects resolve when the module exports an unbranded simulateStrategy', async () => {
    const router = createServerRouter({
      mounts: { '/sim': { ...app, strategy: 'simulate' } },
      // @ts-expect-error -- a literal without the brand is not a SimulateStrategy.
      simulate: () =>
        Promise.resolve({
          simulateStrategy: {
            createSimulateTier: strategy.simulateStrategy.createSimulateTier,
          },
        }),
    });

    await assert.rejects(router.resolve('/sim/contacts'), {
      name: 'TypeError',
    });
  });

  it("rejects each resolve on a simulate mount with the loader's error", async () => {
    const failure = new Error('no core here');

    const router = createServerRouter({
      mounts: { '/app': app, '/sim': { ...app, strategy: 'simulate' } },
      simulate: () => Promise.reject(failure),
    });

    await assert.rejects(router.resolve('/sim/contacts'), failure);
    assert.deepEqual(await router.resolve('/app/contacts'), {
      kind: 'shell',
      mount: '/app',
    });
  });
});
