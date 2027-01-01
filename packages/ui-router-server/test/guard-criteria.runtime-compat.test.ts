import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { memoryLocationPlugin, UIRouter } from 'ui-router-runtime/compat';

import { withDeclaredFields } from '../src/declared-fields.ts';
import { createServerRouter } from '../src/index.ts';
import type {
  SimulateState,
  SimulateStateDeclaration,
  SimulateTransition,
} from '../src/index.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';

// Apart from the other guard specs, as importing compat adds core's members to every runtime router in the process.

interface CoreState extends SimulateState {
  readonly requiresAuth?: boolean;
  root(): CoreState;
  fqn(): string;
}

interface CoreTransition extends SimulateTransition {
  entering(): readonly SimulateStateDeclaration[];
}

const createRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin, { html5Mode: true });

  return router;
};

const guards = {
  'state.requiresAuth': (state: CoreState) => Boolean(state.requiresAuth),
  'state.root()': (state: CoreState) => state.root().name === '',
  'state.fqn()': (state: CoreState) => state.fqn() === 'page',
  'transition.entering()': (_state: CoreState, transition: CoreTransition) =>
    transition.entering().some(({ name }) => name === 'page'),
};

describe('a guard on a router with a ui-router-runtime/compat location', () => {
  for (const [reads, matches] of Object.entries(guards))
    it(`${reads}: redirects, as on @uirouter/core`, async () => {
      const verdict = await createServerRouter({
        mounts: {
          '/app': {
            routes: [
              { name: 'login', url: '/login' },
              { ...{ requiresAuth: true }, name: 'page', url: '/page' },
            ],
            strategy: 'simulate',
            setup({ transitionService, stateService }) {
              transitionService.onBefore(
                {
                  to: (state?: CoreState, transition?: CoreTransition) =>
                    state?.name === 'page' && matches(state, transition!),
                },
                () => stateService.target('login'),
              );
            },
          },
        },
        simulate: () =>
          Promise.resolve({
            simulateStrategy: createSimulateStrategy(createRouter),
          }),
      }).resolve('/app/page');

      assert.deepEqual(verdict, {
        kind: 'redirect',
        mount: '/app',
        location: '/app/login',
        status: 302,
      });
    });

  it('keeps its own register, as its states inherit their declarations already', () => {
    const router = createRouter();
    const { register } = router.stateRegistry;

    withDeclaredFields(router);

    assert.equal(router.stateRegistry.register, register);
  });

  for (const location of ['before', 'after'])
    it(`guards a state the factory queued ${location} the location's install`, async () => {
      const factory = (): UIRouter => {
        const router = location === 'after' ? createRouter() : new UIRouter();
        router.stateRegistry.register({
          ...{ requiresAuth: true },
          name: 'page',
          url: '/page',
          parent: 'area',
        });

        if (location === 'before')
          router.plugin(memoryLocationPlugin, { html5Mode: true });

        return router;
      };

      const { kind } = await createServerRouter({
        mounts: {
          '/app': {
            routes: [
              { name: 'area', url: '' },
              { name: 'login', url: '/login' },
            ],
            strategy: 'simulate',
            setup({ transitionService, stateService }) {
              transitionService.onBefore(
                { to: (state?: CoreState) => Boolean(state?.requiresAuth) },
                () => stateService.target('login'),
              );
            },
          },
        },
        simulate: () =>
          Promise.resolve({
            simulateStrategy: createSimulateStrategy(factory),
          }),
      }).resolve('/app/page');

      assert.equal(kind, 'redirect');
    });
});
