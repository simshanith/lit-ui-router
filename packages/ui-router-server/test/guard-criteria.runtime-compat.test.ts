import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { memoryLocationPlugin, UIRouter } from 'ui-router-runtime/compat';
import { memoryLocationPlugin as plainLocation } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';

import { createCoreRouter } from '../src/core-router.ts';
import { withDeclaredFields } from '../src/declared-fields.ts';
import { createServerRouter } from '../src/index.ts';
import type {
  SimulateRouter,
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

  it('leaves a side router with one alone, where the factory returns a plain runtime router', async () => {
    const page = { ...{ requiresAuth: true }, name: 'page', url: '/page' };
    const sides: UIRouter[] = [];

    const factory = (): UIRouter => {
      const side = createRouter();
      side.stateRegistry.register(page);
      sides.push(side);

      const router = new UIRouter();
      router.plugin(plainLocation, { html5Mode: true });
      router.plugin(urlRulesPlugin);

      return router;
    };

    const { kind } = await createServerRouter({
      mounts: {
        '/app': {
          routes: [{ name: 'login', url: '/login' }, page],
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
        Promise.resolve({ simulateStrategy: createSimulateStrategy(factory) }),
    }).resolve('/app/page');

    assert.equal(kind, 'redirect');

    for (const { stateRegistry } of sides) {
      // SAFETY: a compat location's states inherit their declarations.
      const state = stateRegistry.matcher.find('page') as CoreState | undefined;

      assert.equal(state?.requiresAuth, true);
      assert.equal(state.root(), stateRegistry.root());
    }
  });

  // Core's marker for a class it registers as an instance of.
  class MarkedState {
    static readonly __uiRouterState = true;
    name = 'page';
    url = '/page';
    requiresAuth = true;
  }

  const plainRouter = (): UIRouter => {
    const router = new UIRouter();
    router.plugin(plainLocation, { html5Mode: true });
    router.plugin(urlRulesPlugin);

    return router;
  };

  // Registers a marked class in setup, after `install`.
  const marked = (
    factory: () => SimulateRouter,
    install: (router: UIRouter) => void = () => undefined,
  ) =>
    createServerRouter({
      mounts: {
        '/app': {
          routes: [{ name: 'login', url: '/login' }],
          strategy: 'simulate',
          setup(router) {
            // SAFETY: setup gets the whole pooled router.
            const pooled = router as UIRouter;
            install(pooled);
            // SAFETY: a marked class stands for its instance, past the types.
            pooled.stateRegistry.register(MarkedState as never);
            router.transitionService.onBefore(
              { to: (state?: CoreState) => Boolean(state?.requiresAuth) },
              () => router.stateService.target('login'),
            );
          },
        },
      },
      simulate: () =>
        Promise.resolve({ simulateStrategy: createSimulateStrategy(factory) }),
    }).resolve('/app/page');

  it('guards a class marked __uiRouterState, as on @uirouter/core, when the factory installs the location', async () => {
    for (const factory of [createCoreRouter, createRouter])
      assert.equal((await marked(factory)).kind, 'redirect');
  });

  it('rejects a mount whose setup registers one after installing the location itself', async () => {
    await assert.rejects(
      marked(plainRouter, (router) => {
        router.plugin(memoryLocationPlugin, { html5Mode: true });
      }),
      /mount '\/app' couldn't build its router: .*__uiRouterState/,
    );
  });

  it('shows no $$state in for…in when the location installs after the link', () => {
    const keysOf = (router: UIRouter) => {
      router.stateRegistry.register({ name: 'page', url: '/page' });

      const state = router.stateRegistry.matcher.find('page')!;
      const keys: string[] = [];

      for (const key in state) keys.push(key);

      return keys.includes('$$state');
    };

    const late = withDeclaredFields(plainRouter());
    late.plugin(memoryLocationPlugin, { html5Mode: true });

    assert.equal(keysOf(createRouter()), true);
    assert.equal(keysOf(late), false);
  });

  // Queued states, with a guard on the state's own field.
  const queuing = (
    factory: () => SimulateRouter,
    edit: (router: UIRouter) => void = () => undefined,
  ) =>
    createServerRouter({
      mounts: {
        '/app': {
          routes: [
            { name: 'area', url: '' },
            { name: 'login', url: '/login' },
          ],
          strategy: 'simulate',
          setup(router) {
            // SAFETY: setup gets the whole pooled router.
            edit(router as UIRouter);
            router.transitionService.onBefore(
              { to: (state?: CoreState) => Boolean(state?.requiresAuth) },
              () => router.stateService.target('login'),
            );
          },
        },
      },
      simulate: () =>
        Promise.resolve({ simulateStrategy: createSimulateStrategy(factory) }),
    }).resolve('/app/page');

  it('guards on routers built ahead that share one queued declaration, as on @uirouter/core', async () => {
    for (const build of [createCoreRouter, createRouter]) {
      const shared = {
        ...{ requiresAuth: true },
        name: 'page',
        url: '/page',
        parent: 'area',
      };

      const pool = Array.from({ length: 3 }, () => {
        const router = build();
        router.stateRegistry.register(shared);

        return router;
      });

      assert.equal((await queuing(() => pool.pop()!)).kind, 'redirect');
    }
  });

  it('reads a change to a state queued before the location installs, with a builder', async () => {
    const factory = (): UIRouter => {
      const router = new UIRouter();
      router.plugin(viewsPlugin);
      router.stateRegistry.decorator('probe', () => undefined);
      router.stateRegistry.register({
        ...{ requiresAuth: false },
        name: 'page',
        url: '/page',
        parent: 'area',
      });
      router.plugin(memoryLocationPlugin, { html5Mode: true });

      return router;
    };

    const { kind } = await queuing(factory, ({ stateRegistry }) => {
      Object.assign(stateRegistry.get('page')!, { requiresAuth: true });
    });

    assert.equal(kind, 'redirect');
  });
});
