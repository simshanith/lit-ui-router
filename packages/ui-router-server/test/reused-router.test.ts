import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { memoryLocationPlugin } from '@uirouter/core';
import type { UIRouter } from '@uirouter/core';

import { createServerRouter } from '../src/index.ts';
import type { MountConfig, ServerRouter } from '../src/index.ts';
import {
  createRouter,
  createRuntimeServerRouter,
  routerKind,
} from './router-kind.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';

type Factory = () => UIRouter;

const SHELL = { kind: 'shell', mount: '/app' };

const LOGIN = {
  kind: 'redirect',
  mount: '/app',
  location: '/app/login',
  status: 302,
};

const REASON =
  'createSimulateStrategy: the factory returned a router that was returned before; return a new router from every call';

const REFUSED = {
  name: 'Error',
  message: `createSimulateStrategy: mount '/app' couldn't build its router: TypeError: ${REASON}`,
};

const build: Factory = () => {
  if (routerKind() === 'ui-router-runtime')
    // SAFETY: these specs call only members both routers have.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
    return createRuntimeServerRouter() as unknown as UIRouter;

  const router = createRouter();
  router.plugin(memoryLocationPlugin);

  return router;
};

const serve = (
  factory: Factory,
  mount: Partial<MountConfig> = {},
): ServerRouter =>
  createServerRouter({
    mounts: {
      '/app': {
        routes: [
          { name: 'page', url: '/page' },
          { name: 'secret', url: '/secret' },
          { name: 'login', url: '/login' },
          { name: 'notFound' },
        ],
        strategy: 'simulate',
        otherwise: { state: 'notFound' },
        ...mount,
      },
    },
    simulate: () =>
      Promise.resolve({ simulateStrategy: createSimulateStrategy(factory) }),
  });

// Takes a mount's states off a router, so the next mount could register its own.
const emptied = (router: UIRouter): UIRouter => {
  const { stateRegistry } = router;

  for (const { name } of stateRegistry.get())
    if (name) stateRegistry.deregister(name);

  return router;
};

const guard: MountConfig['setup'] = ({ transitionService, stateService }) => {
  transitionService.onBefore({ to: 'secret' }, () =>
    stateService.target('login'),
  );
};

const PATHS = ['/app/page', '/app/nope', '/app/secret', '/app/page'];

describe('a factory that returns a router it returned before', () => {
  for (const prewarm of [0, 2])
    for (const setup of [undefined, guard]) {
      const mount = { prewarm, setup };
      const on = `prewarm ${prewarm}, ${setup ? 'with' : 'without'} setup`;

      it(`is refused from the first request (${on})`, async () => {
        const only = build();
        const router = serve(() => only, mount);

        for (const path of PATHS)
          await assert.rejects(router.resolve(path), REFUSED);
      });

      it(`is refused when it takes the states off first (${on})`, async () => {
        const only = build();
        const router = serve(() => emptied(only), mount);

        for (const path of PATHS)
          await assert.rejects(router.resolve(path), REFUSED);
      });

      // The checked router served nothing, so this refusal is stricter than it must be.
      it(`loses one build when only the checked router comes back (${on})`, async () => {
        const first = build();
        let calls = 0;
        const router = serve(() => (++calls <= 2 ? first : build()), mount);

        // A prewarm build takes the refusal, and requests build their own.
        if (prewarm === 0)
          await assert.rejects(router.resolve('/app/page'), REFUSED);

        assert.deepEqual(await router.resolve('/app/page'), SHELL);
        assert.deepEqual(
          await router.resolve('/app/secret'),
          setup ? LOGIN : SHELL,
        );
      });
    }

  it('is refused before the strategy changes it', async () => {
    const only = build();
    const router = serve(() => only);
    await assert.rejects(router.resolve('/app/page'), REFUSED);

    only.transitionService.onBefore({}, () => undefined);

    // SAFETY: both routers keep a hook's criteria here, and read them as it runs.
    const hook = only.transitionService.getHooks('onBefore').at(-1) as {
      matchCriteria: object | null;
    };

    // As core and ui-router-runtime 0.10.0 leave a hook registered with null; later ones give it `{}`.
    hook.matchCriteria = null;

    await assert.rejects(router.resolve('/app/page'), REFUSED);
    assert.equal(hook.matchCriteria, null);
  });

  it('is refused on a second server router, as its factory is checked and as it serves', async () => {
    const built: UIRouter[] = [];

    const first = serve(() => {
      const router = build();
      built.push(router);

      return router;
    });

    assert.deepEqual(await first.resolve('/app/page'), SHELL);
    const [checked, served] = built;

    for (const router of [checked, served])
      await assert.rejects(serve(() => router).resolve('/app/page'), {
        name: 'TypeError',
        message: REASON,
      });

    const own = build();
    let calls = 0;

    await assert.rejects(
      serve(() => (calls++ === 0 ? own : served)).resolve('/app/page'),
      REFUSED,
    );
    assert.deepEqual(await first.resolve('/app/page'), SHELL);
  });

  // The refusal comes after the factory has run, so it can't undo what the factory did to a router in use.
  it('known limit: a request loses its redirect when the factory takes the states off its router', async () => {
    const pool = [build(), build()];
    let calls = 0;
    let enter!: () => void;
    const entered = new Promise<void>((resolve) => (enter = resolve));
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));

    const router = serve(() => emptied(pool[calls++ % pool.length]), {
      setup({ transitionService, stateService }) {
        transitionService.onBefore({ to: 'secret' }, async () => {
          enter();
          await held;

          return stateService.target('login');
        });
      },
    });

    const verdict = router.resolve('/app/secret');
    await Promise.race([entered, verdict]);

    for (let request = 0; request < pool.length; request++)
      await assert.rejects(router.resolve('/app/page'), REFUSED);

    release();
    assert.deepEqual(await verdict, SHELL);
  });
});
