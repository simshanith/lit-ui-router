// Serves, on the strategy and hook its arguments name, a guarded request beside a hook with each criterion of another type, and prints each answer. A process of its own, with no unhandledRejection listener: on a rejection Node ends it.
import { createCoreRouter } from '../../src/core-router.ts';
import { createServerRouter } from '../../src/index.ts';
import type { SimulateLoader } from '../../src/index.ts';
import { createSimulateStrategy } from '../../src/strategies-simulate-router.ts';
import { createRuntimeServerRouter } from '../router-kind.ts';

const [, , router, hook] = process.argv;

const createRouter =
  router === 'core' ? createCoreRouter : createRuntimeServerRouter;

const simulate: SimulateLoader =
  router === 'simulate-runtime'
    ? () => import('../../src/strategies-simulate-runtime.ts')
    : () =>
        Promise.resolve({
          simulateStrategy: createSimulateStrategy(createRouter),
        });

const values: unknown[] = [
  0,
  {},
  new Set(['x']),
  new Map(),
  /x/,
  new Date(0),
  Symbol('x'),
  1n,
];

for (const value of values) {
  const { resolve } = createServerRouter({
    mounts: {
      '/app': {
        routes: [
          { name: 'x', url: '/x' },
          { name: 'login', url: '/login' },
        ],
        strategy: 'simulate',
        setup({ transitionService, stateService }) {
          // SAFETY: what a JS caller can write, on a hook the spec names.
          transitionService[hook as 'onSuccess' | 'onError'](
            { to: value } as never,
            () => undefined,
          );
          transitionService.onBefore({ to: 'x' }, () =>
            stateService.target('login'),
          );
        },
      },
    },
    simulate,
  });

  console.log(JSON.stringify(await resolve('/app/x')));
  await new Promise((resolve) => {
    setImmediate(resolve);
  });
}
