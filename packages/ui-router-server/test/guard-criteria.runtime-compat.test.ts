import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { memoryLocationPlugin, UIRouter } from 'ui-router-runtime/compat';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';
import { memoryLocationPlugin as plainLocation } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';
import {
  memoryLocationPlugin as floorLocation,
  UIRouter as FloorRouter,
} from 'ui-router-runtime-floor/compat';
import { lazyLoadPlugin as floorLazyLoad } from 'ui-router-runtime-floor/lazy-load';
import { viewsPlugin as floorViews } from 'ui-router-runtime-floor/views';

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
  readonly self: { readonly requiresAuth?: boolean };
  root(): CoreState;
  fqn(): string;
  is(name: string): boolean;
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
            // SAFETY: setup gets the mount's whole router.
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
            // SAFETY: setup gets the mount's whole router.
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

  // A declaration without Object.prototype, which the location's own link keeps that way.
  const bare = (fields: { name?: string; parent?: string } = {}) =>
    // SAFETY: the fields, on no prototype.
    Object.assign(Object.create(null) as { name: string }, {
      name: 'page',
      url: '/page',
      requiresAuth: true,
      ...fields,
    });

  type Queue = (router: SimulateRouter) => void;

  const registryOf = (router: SimulateRouter) =>
    // SAFETY: both hooks get the whole router.
    (router as UIRouter).stateRegistry;

  // Each builds a router, and queues what it is given before or after the location installs.
  const compatRouters = [
    {
      label: '@uirouter/core',
      build: (before?: Queue, after?: Queue): SimulateRouter => {
        const router = createCoreRouter();
        before?.(router);
        after?.(router);

        return router;
      },
    },
    ...[false, true].flatMap((views) => [
      {
        label: `ui-router-runtime, ${views ? 'with' : 'without'} viewsPlugin`,
        build: (before?: Queue, after?: Queue): SimulateRouter => {
          const router = new UIRouter();
          router.plugin(lazyLoadPlugin);

          if (views) router.plugin(viewsPlugin);

          before?.(router);
          router.plugin(memoryLocationPlugin, { html5Mode: true });
          after?.(router);

          return router;
        },
      },
      {
        label: `its published floor, ${views ? 'with' : 'without'} viewsPlugin`,
        build: (before?: Queue, after?: Queue): SimulateRouter => {
          const router = new FloorRouter();
          router.plugin(floorLazyLoad);

          if (views) router.plugin(floorViews);

          before?.(router);
          router.plugin(floorLocation, { html5Mode: true });
          after?.(router);

          return router;
        },
      },
    ]),
  ];

  const lazyBare: Queue = (router) => {
    registryOf(router).register({
      name: 'lazy.**',
      url: '/lazy',
      lazyLoad: () =>
        Promise.resolve({
          states: [{ name: 'lazy', url: '/lazy' }, bare({ name: 'lazy.page' })],
        }),
    });
  };

  const queueBare: Queue = (router) => {
    registryOf(router).register(bare({ parent: 'area' }));
  };

  const addArea: Queue = (router) => {
    registryOf(router).register({ name: 'area', url: '' });
  };

  const lockdowns: {
    done: string;
    lock(declaration: SimulateStateDeclaration): SimulateStateDeclaration;
  }[] = [
    { done: 'frozen', lock: Object.freeze },
    { done: 'sealed', lock: Object.seal },
    { done: 'made non-extensible', lock: Object.preventExtensions },
  ];

  const bareCases: {
    from: string;
    before?: Queue;
    after?: Queue;
    setup: Queue;
    url?: string;
  }[] = [
    { from: 'loaded by lazyLoad', setup: lazyBare, url: '/app/lazy/page' },
    {
      from: 'registered in setup',
      setup: (router) => {
        registryOf(router).register(bare());
      },
    },
    {
      from: 'queued before the location installed',
      before: queueBare,
      setup: addArea,
    },
    {
      from: 'queued after the location installed',
      after: queueBare,
      setup: addArea,
    },
    ...lockdowns.flatMap(({ done, lock }) => [
      {
        from: `registered in setup, then ${done}`,
        setup: (router: SimulateRouter) => {
          const declaration = bare();
          registryOf(router).register(declaration);
          lock(declaration);
        },
      },
      {
        from: `loaded by lazyLoad, then ${done} by a listener`,
        setup: (router: SimulateRouter) => {
          registryOf(router).onStatesChanged((event, states) => {
            // Not the one that loads it, whose lazyLoad the router then removes.
            if (event === 'registered')
              states
                .filter(({ name }) => name!.endsWith('page'))
                .forEach((state) => lock(state));
          });
          lazyBare(router);
        },
        url: '/app/lazy/page',
      },
    ]),
  ];

  const bareReads = {
    'state.requiresAuth': (state: CoreState) => Boolean(state.requiresAuth),
    'state.self.requiresAuth': ({ self }: CoreState) =>
      Boolean(self.requiresAuth),
    "'requiresAuth' in state": (state: CoreState) => 'requiresAuth' in state,
    'state.root()': (state: CoreState) => state.root().name === '',
  };

  const answerBare = (
    createSimulateRouter: () => SimulateRouter,
    setup: Queue,
    matches: (state: CoreState) => boolean,
    url = '/app/page',
  ) =>
    createServerRouter({
      mounts: {
        '/app': {
          routes: [{ name: 'login', url: '/login' }],
          strategy: 'simulate',
          setup(router) {
            setup(router);
            router.transitionService.onBefore(
              {
                to: (state?: CoreState) =>
                  Boolean(state?.name.endsWith('page')) && matches(state!),
              },
              () => router.stateService.target('login'),
            );
          },
        },
      },
      simulate: () =>
        Promise.resolve({
          simulateStrategy: createSimulateStrategy(createSimulateRouter),
        }),
    }).resolve(url);

  for (const { from, before, after, setup, url } of bareCases)
    for (const [reads, matches] of Object.entries(bareReads))
      for (const { label, build } of compatRouters)
        it(`reads ${reads} of a declaration with no prototype, ${from} (${label})`, async () => {
          assert.deepEqual(
            await answerBare(() => build(before, after), setup, matches, url),
            {
              kind: 'redirect',
              mount: '/app',
              location: '/app/login',
              status: 302,
            },
          );
        });

  for (const [reads, matches] of Object.entries({
    'state.fqn()': (state: CoreState) => state.fqn() === 'page',
    "state.is('page')": (state: CoreState) => state.is('page'),
  }))
    it(`runs a guard that calls ${reads} on a declaration with no prototype, where core's throws, as the docs list`, async () => {
      for (const { label, build } of compatRouters) {
        const verdict = answerBare(
          () => build(),
          (router) => {
            registryOf(router).register(bare());
          },
          matches,
        );

        // On this entry a guard's throw rejects, on a core router too.
        if (label === '@uirouter/core')
          await assert.rejects(verdict, TypeError, label);
        else assert.equal((await verdict).kind, 'redirect', label);
      }
    });

  it('gives a declaration with no prototype the same chain as a plain one, where the location installs first', () => {
    const { stateRegistry } = withDeclaredFields(createRouter());

    // SAFETY: both fields are assigned here.
    const bare = Object.assign(
      Object.create(null) as { name: string; requiresAuth: boolean },
      { name: 'bare', requiresAuth: false },
    );

    stateRegistry.register(bare);
    stateRegistry.register({ name: 'plain' });
    bare.requiresAuth = true;

    const state = stateRegistry.matcher.find('bare')!;

    const members = (name: string) =>
      Reflect.ownKeys(
        // SAFETY: a linked state's prototype is an object.
        Object.getPrototypeOf(stateRegistry.matcher.find(name)) as object,
      );

    assert.ok(state instanceof Object);
    // SAFETY: the declaration above has the field.
    assert.equal((state as { requiresAuth?: boolean }).requiresAuth, true);
    assert.deepEqual(members('bare'), members('plain'));
  });

  it('rejects a mount whose queued declaration with no prototype is sealed before it registers, as the docs list', async () => {
    for (const { label, build } of compatRouters) {
      let declaration = bare();

      const verdict = answerBare(
        () =>
          build((router) => {
            declaration = bare({ parent: 'area' });
            registryOf(router).register(declaration);
          }),
        (router) => {
          Object.seal(declaration);
          addArea(router);
        },
        bareReads['state.requiresAuth'],
      );

      if (label === '@uirouter/core')
        assert.equal((await verdict).kind, 'redirect');
      else
        await assert.rejects(
          verdict,
          /mount '\/app' couldn't build its router: .*invalid 'what' in when\(\)/,
          label,
        );
    }
  });

  it('rejects on a runtime without _compileState, naming the version it needs', async () => {
    for (const { label, build } of compatRouters.slice(1))
      await assert.rejects(
        answerBare(
          () =>
            Object.defineProperty(build(), '_compileState', {
              value: undefined,
            }),
          () => undefined,
          () => false,
        ),
        /mount '\/app' couldn't build its router: .*needs ui-router-runtime 0\.10\.0 or later/,
        label,
      );
  });
});
