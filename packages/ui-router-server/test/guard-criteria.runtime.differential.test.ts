import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { UIRouter } from 'ui-router-runtime';
import type { StateDeclaration } from 'ui-router-runtime';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';
import { UIRouter as FloorRouter } from 'ui-router-runtime-floor';
import { lazyLoadPlugin as floorLazyLoad } from 'ui-router-runtime-floor/lazy-load';
import { memoryLocationPlugin as floorLocation } from 'ui-router-runtime-floor/location/memory';
import { urlRulesPlugin as floorUrlRules } from 'ui-router-runtime-floor/url-rules';
import { viewsPlugin as floorViews } from 'ui-router-runtime-floor/views';

import { createCoreRouter } from '../src/core-router.ts';
import { withDeclaredFields } from '../src/declared-fields.ts';
import { createServerRouter, locals } from '../src/index.ts';
import type {
  RouteDeclaration,
  SimulateLoader,
  SimulateRouter,
  SimulateState,
  SimulateStateDeclaration,
  SimulateTransition,
  SimulateTransitionService,
} from '../src/index.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';

// A guard that reads a route's own fields runs on a runtime router as on core, with and without viewsPlugin, on the workspace runtime, on the entry that builds its router itself, and on the published floor of the peer range.

interface Guarded {
  readonly requiresAuth?: boolean;
  readonly roles?: readonly string[];
  readonly level?: number;
}

// What a JavaScript guard, or one shared with a core client, can reach past the types setup promises.
interface CoreState extends SimulateState, Guarded {
  toString(): string;
  readonly parent?: CoreState | null;
  readonly abstract?: boolean;
  readonly self: SimulateStateDeclaration & Guarded;
  readonly root?: () => CoreState;
  readonly fqn?: () => string;
  readonly is?: (name: string) => boolean;
  readonly parameters?: () => readonly object[];
  readonly lazyLoad?: () => Promise<object>;
  readonly resolvePolicy?: object;
  readonly views?: object;
  readonly resolvables?: object | string;
  readonly onEnter?: () => void;
  readonly onExit?: () => void;
  readonly onRetain?: () => void;
}

interface Declared extends SimulateStateDeclaration {
  requiresAuth?: boolean;
  roles?: readonly string[];
  level?: number;
  abstract?: boolean;
  url?: string;
  lazyLoad?: () => Promise<{ states?: Declared[] }>;
  resolvePolicy?: object;
  views?: object;
  resolvables?: string;
  onEnter?: () => object | undefined;
  onExit?: () => void;
  onRetain?: () => void;
  $$state?: () => CoreState;
}

interface CoreTransition extends SimulateTransition {
  $to(): CoreState;
  to(): Declared;
  treeChanges(path: 'to'): readonly { readonly state: CoreState }[];
  readonly entering?: () => readonly Declared[];
  readonly exiting?: () => readonly Declared[];
  readonly retained?: () => readonly Declared[];
  readonly paramsChanged?: () => object;
  readonly originalTransition?: () => CoreTransition;
}

// The mount's router behind setup's narrow type.
interface DrivenRouter extends SimulateRouter {
  readonly globals: {
    readonly current: Declared;
    readonly $current: CoreState;
  };
  readonly stateRegistry: {
    get(name: string): Declared | null;
    register(state: Declared): void;
    deregister(name: string): void;
    readonly matcher: { find(name: string): CoreState | undefined };
    decorator?(
      name: string,
      builder: (state: CoreState) => boolean | object | undefined,
    ): () => void;
    onStatesChanged(
      listener: (event: string, states: readonly Declared[]) => void,
    ): () => void;
  };
  plugin(plugin: never): void;
  readonly stateService: SimulateRouter['stateService'] & {
    defaultErrorHandler(handler: () => void): void;
    go(name: string): Promise<object>;
  };
}

// A router that takes its own state object, which each runtime version types as its own.
interface StateTakingRouter<State> extends SimulateRouter {
  readonly stateRegistry: {
    register(state: Declared): void;
    readonly matcher: { find(name: string): State | undefined };
  };
  readonly stateService: SimulateRouter['stateService'] & {
    target(state: State): { name(): string | undefined };
  };
  readonly urlService?: {
    readonly rules?: {
      readonly urlRuleFactory: { create(what: State): { type: string } };
    };
  };
}

const runtimeRouter = (views: boolean) => (): UIRouter => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin, { html5Mode: true });
  router.plugin(urlRulesPlugin);
  router.plugin(lazyLoadPlugin);

  if (views) router.plugin(viewsPlugin);

  return router;
};

const floorRouter = (views: boolean) => (): FloorRouter => {
  const router = new FloorRouter();
  router.plugin(floorLocation, { html5Mode: true });
  router.plugin(floorUrlRules);
  router.plugin(floorLazyLoad);

  if (views) router.plugin(floorViews);

  return router;
};

const on =
  (createRouter: () => SimulateRouter): SimulateLoader =>
  () =>
    Promise.resolve({ simulateStrategy: createSimulateStrategy(createRouter) });

const core: SimulateLoader = () => import('../src/strategies-simulate.ts');

const runtimes = [
  {
    name: 'ui-router-runtime',
    views: false,
    createRouter: runtimeRouter(false),
  },
  { name: 'ui-router-runtime', views: true, createRouter: runtimeRouter(true) },
  {
    name: 'its published floor',
    views: false,
    createRouter: floorRouter(false),
  },
  { name: 'its published floor', views: true, createRouter: floorRouter(true) },
].map(({ name, views, createRouter }) => ({
  views,
  createRouter,
  simulate: on(createRouter),
  label: `${name}, ${views ? 'with' : 'without'} viewsPlugin`,
}));

// What takes a mount alone; the entry that builds its router takes no factory.
const entries = [
  ...runtimes,
  {
    views: true,
    simulate: () => import('../src/strategies-simulate-runtime.ts'),
    label: 'strategies/simulate-runtime',
  },
];

const page = {
  name: 'page',
  url: '/page',
  requiresAuth: true,
  data: { requiresAuth: true },
};

const login = { name: 'login', url: '/login' };

const routes: RouteDeclaration[] = [{ name: 'home', url: '' }, login, page];

type Setup = (router: SimulateRouter) => void;

const verdict = (simulate: SimulateLoader, setup: Setup) =>
  createServerRouter({
    mounts: { '/app': { routes, strategy: 'simulate', setup } },
    simulate,
  }).resolve('/app/page');

const LOGIN = {
  kind: 'redirect',
  mount: '/app',
  location: '/app/login',
  status: 302,
};

const SHELL = { kind: 'shell', mount: '/app' };

const byState =
  (
    reads: (state: CoreState) => boolean,
    hook: 'onBefore' | 'onStart' | 'onEnter' = 'onBefore',
    criterion: 'to' | 'entering' = 'to',
  ): Setup =>
  ({ transitionService, stateService }) => {
    transitionService[hook](
      // Login is let through, as `root` is on every core state.
      {
        [criterion]: (state?: CoreState) =>
          state?.name === 'page' && reads(state),
      },
      () => stateService.target('login'),
    );
  };

const byTransition =
  (reads: (transition: CoreTransition) => boolean): Setup =>
  ({ transitionService, stateService }) => {
    transitionService.onBefore({}, (transition: CoreTransition) =>
      transition.to().name === 'page' && reads(transition)
        ? stateService.target('login')
        : undefined,
    );
  };

const auth = (state?: Guarded | null) => Boolean(state?.requiresAuth);

const registryOf = (router: SimulateRouter) =>
  // SAFETY: setup gets the mount's whole router.
  (router as DrivenRouter).stateRegistry;

const everywhere: { reads: string; setup: Setup }[] = [
  { reads: 'state.requiresAuth, as `to`', setup: byState(auth) },
  {
    reads: 'state.requiresAuth, as `entering`',
    setup: byState(auth, 'onBefore', 'entering'),
  },
  {
    reads: 'state.requiresAuth, in onStart',
    setup: byState(auth, 'onStart'),
  },
  {
    reads: 'state.requiresAuth, in onEnter',
    setup: byState(auth, 'onEnter', 'entering'),
  },
  {
    reads: 'transition.$to().requiresAuth',
    setup: byTransition((transition) => auth(transition.$to())),
  },
  {
    reads: "transition.treeChanges('to')",
    setup: byTransition((transition) =>
      transition.treeChanges('to').some(({ state }) => auth(state)),
    ),
  },
  {
    reads: 'stateRegistry.matcher.find()',
    setup: byTransition(({ router }) =>
      auth(registryOf(router).matcher.find('page')),
    ),
  },
  {
    reads: 'transition.to().$$state()',
    setup: byTransition((transition) => auth(transition.to().$$state!())),
  },
  {
    reads: 'state.self.requiresAuth',
    setup: byState(({ self }) => auth(self)),
  },
  {
    reads: 'for…in over the state',
    setup: byState((state) => {
      const keys: string[] = [];

      for (const key in state) keys.push(key);

      return keys.includes('requiresAuth');
    }),
  },
  {
    reads: 'state.data.requiresAuth',
    setup: byState((state) =>
      // SAFETY: the one guarded row sets requiresAuth as a boolean
      auth(state.data as Guarded | undefined),
    ),
  },
  {
    reads: 'transition.to().requiresAuth',
    setup: byTransition((transition) => auth(transition.to())),
  },
];

// The README's list of what stays on core: each redirects there.
const coreOnly: { reads: string; setup: Setup; absent?: true }[] = [
  {
    reads: 'state.root',
    setup: byState((state) => Boolean(state.root)),
    absent: true,
  },
  {
    reads: 'transition.entering?.()',
    setup: byTransition((transition) =>
      Boolean(transition.entering?.().some(auth)),
    ),
    absent: true,
  },
  { reads: 'state.root()', setup: byState((state) => Boolean(state.root!())) },
  { reads: 'state.fqn()', setup: byState((state) => state.fqn!() === 'page') },
  { reads: 'state.is()', setup: byState((state) => state.is!('page')) },
  {
    reads: 'state.is?.()',
    setup: byState((state) => state.is?.('page') ?? false),
    absent: true,
  },
  {
    reads: 'state.parameters()',
    setup: byState((state) => Boolean(state.parameters!())),
  },
  {
    reads: 'transition.entering()',
    setup: byTransition((transition) => transition.entering!().some(auth)),
  },
  {
    reads: 'transition.exiting()',
    setup: byTransition((transition) => !transition.exiting!().some(auth)),
  },
  {
    reads: 'transition.retained()',
    setup: byTransition((transition) => !transition.retained!().some(auth)),
  },
  {
    reads: 'transition.paramsChanged()',
    setup: byTransition((transition) => Boolean(transition.paramsChanged!())),
  },
  {
    reads: 'transition.originalTransition()',
    setup: byTransition(
      (transition) => transition.originalTransition!() === transition,
    ),
  },
];

describe('a guard on a simulate mount, by what it reads', () => {
  for (const { reads, setup } of [...everywhere, ...coreOnly])
    it(`${reads}: redirects on @uirouter/core`, async () => {
      assert.deepEqual(await verdict(core, setup), LOGIN);
    });

  for (const { label, simulate } of entries) {
    for (const { reads, setup } of everywhere)
      it(`${reads}: redirects on ${label}`, async () => {
        assert.deepEqual(await verdict(simulate, setup), LOGIN);
      });

    for (const { reads, setup, absent } of coreOnly)
      if (absent)
        it(`${reads}, which only core has and nothing calls: answers the shell on ${label}`, async () => {
          assert.deepEqual(await verdict(simulate, setup), SHELL);
        });
      else
        it(`${reads}, which only core has: rejects the request on ${label}`, async () => {
          await assert.rejects(verdict(simulate, setup), {
            name: 'TypeError',
            message: /is not a function/,
          });
        });
  }

  it('runs on a core router the factory builds', async () => {
    assert.deepEqual(await verdict(on(createCoreRouter), byState(auth)), LOGIN);
  });
});

// A mount's router, with home and login registered.
const routerOn = async (simulate: SimulateLoader): Promise<DrivenRouter> => {
  let pooled: SimulateRouter | undefined;

  await createServerRouter({
    mounts: {
      '/app': {
        routes: routes.slice(0, 2),
        strategy: 'simulate',
        setup(router) {
          pooled = router;
        },
      },
    },
    simulate,
  }).resolve('/app/login');
  assert.ok(pooled);

  // SAFETY: setup gets the mount's whole router.
  return pooled as DrivenRouter;
};

// Every place a state is read, for a transition into `name`.
const readsOf = async (router: DrivenRouter, name: string) => {
  const seen: (boolean | undefined)[] = [];
  const service: SimulateTransitionService = router.transitionService;

  service.onBefore(
    {
      to: (state?: CoreState) => {
        if (state?.name === name) seen[0] = auth(state);

        return false;
      },
    },
    () => undefined,
  );
  service.onStart({}, (transition: CoreTransition) => {
    if (transition.to().name !== name) return;
    seen[1] = auth(transition.$to());
    seen[2] = auth(transition.treeChanges('to').at(-1)?.state);
  });
  await router.stateService.go(name);

  return [
    router.globals.$current.name,
    ...seen,
    auth(router.globals.$current),
    auth(router.stateRegistry.matcher.find(name)),
    auth(router.stateRegistry.get(name)?.$$state!()),
  ];
};

const READ = [true, true, true, true, true, true];

const declared: Declared = { name: 'page', url: '/page', requiresAuth: true };

class PageState implements Declared {
  name = 'page';
  url = '/page';

  get requiresAuth(): boolean {
    return true;
  }
}

const scenarios: {
  when: string;
  name?: string;
  prepare(router: DrivenRouter): void | Promise<object>;
  carries?: boolean;
}[] = [
  {
    when: 'registered later',
    prepare: ({ stateRegistry }) => stateRegistry.register({ ...declared }),
  },
  {
    when: 'loaded by a future state',
    prepare: ({ stateRegistry }) =>
      stateRegistry.register({
        name: 'page.**',
        url: '/page',
        lazyLoad: () => Promise.resolve({ states: [{ ...declared }] }),
      }),
  },
  {
    when: "loaded by its parent's lazyLoad",
    name: 'area.page',
    prepare: ({ stateRegistry, stateService }) => {
      stateRegistry.register({
        name: 'area',
        url: '/area',
        lazyLoad: () =>
          Promise.resolve({ states: [{ ...declared, name: 'area.page' }] }),
      });

      return stateService.go('area');
    },
  },
  {
    when: 'registered again',
    prepare: ({ stateRegistry }) => {
      stateRegistry.register({ ...declared, requiresAuth: false });
      stateRegistry.deregister('page');
      stateRegistry.register({ ...declared });
    },
  },
  {
    when: 'queued until its parent registers',
    name: 'area.page',
    prepare: ({ stateRegistry }) => {
      stateRegistry.register({ ...declared, name: 'area.page' });
      stateRegistry.register({ name: 'area', url: '/area' });
    },
  },
  {
    when: 'registered as an instance whose class has the field',
    prepare: ({ stateRegistry }) => stateRegistry.register(new PageState()),
  },
  {
    when: 'registered as an object that inherits the field',
    prepare: ({ stateRegistry }) =>
      stateRegistry.register(
        // SAFETY: an object that inherits what the prototype holds.
        Object.assign(Object.create({ requiresAuth: true }) as Declared, {
          name: 'page',
          url: '/page',
        }),
      ),
  },
  {
    when: 'registered with the field non-enumerable',
    prepare: ({ stateRegistry }) =>
      stateRegistry.register(
        Object.defineProperty({ name: 'page', url: '/page' }, 'requiresAuth', {
          value: true,
        }),
      ),
  },
  {
    when: 'edited after it registered',
    prepare: ({ stateRegistry }) => {
      stateRegistry.register({ ...declared, requiresAuth: false });
      stateRegistry.get('page')!.requiresAuth = true;
    },
  },
  {
    when: 'given the field after it registered',
    prepare: ({ stateRegistry }) => {
      stateRegistry.register({ name: 'page', url: '/page' });
      stateRegistry.get('page')!.requiresAuth = true;
    },
  },
  {
    when: 'whose batch then throws',
    prepare: ({ stateRegistry }) => {
      stateRegistry.register({ name: 'page.bad', url: '/{x:[}' });
      assert.throws(() => stateRegistry.register({ ...declared }));
    },
  },
  {
    when: 'the child of the state that declares it, which inherits only data',
    name: 'page.child',
    carries: false,
    prepare: ({ stateRegistry }) => {
      stateRegistry.register({ ...declared });
      stateRegistry.register({ name: 'page.child', url: '/child' });
    },
  },
];

describe("a state's own field, read on a mount's router", () => {
  for (const { label, simulate } of [
    { label: '@uirouter/core', simulate: core },
    ...entries,
  ])
    for (const { when, name = 'page', prepare, carries = true } of scenarios)
      it(`${carries ? 'shows' : 'is absent'} on a state ${when} (${label})`, async () => {
        const router = await routerOn(simulate);
        await prepare(router);

        assert.deepEqual(await readsOf(router, name), [
          name,
          ...READ.map(() => carries),
        ]);
      });

  for (const { label, simulate } of [
    { label: '@uirouter/core', simulate: core },
    ...entries.filter(({ views }) => views),
  ])
    it(`shows in a builder (${label})`, async () => {
      for (const declare of [
        () => ({ ...declared }),
        () => new PageState(),
        () =>
          Object.defineProperty(
            { name: 'page', url: '/page' },
            'requiresAuth',
            { value: true },
          ),
      ]) {
        const { stateRegistry } = await routerOn(simulate);
        const seen: boolean[] = [];

        stateRegistry.decorator!('probe', (state) => {
          seen.push(auth(state));

          return undefined;
        });
        stateRegistry.register(declare());

        assert.deepEqual(seen, [true]);
      }
    });
});

describe('a guard whatever the router and the route hold', () => {
  const AUTH = Symbol('requiresAuth');

  const toLogin =
    (reads: (state: CoreState & { [AUTH]?: boolean }) => boolean): Setup =>
    ({ transitionService, stateService }) => {
      transitionService.onBefore(
        { to: (state?: CoreState) => state?.name === 'page' && reads(state) },
        () => stateService.target('login'),
      );
    };

  const answer = (
    createRouter: () => SimulateRouter,
    extra: RouteDeclaration[],
    setup: Setup,
  ) =>
    createServerRouter({
      mounts: {
        '/app': {
          routes: [...routes.slice(0, 2), ...extra],
          strategy: 'simulate',
          setup,
        },
      },
      simulate: on(createRouter),
    }).resolve('/app/page');

  // The factory's own listener, ahead of anything the entry adds.
  const listening =
    (
      createRouter: () => SimulateRouter,
      listen: (router: DrivenRouter) => void,
    ) =>
    (): SimulateRouter => {
      const router = createRouter();
      // SAFETY: the factory builds the whole router.
      listen(router as DrivenRouter);

      return router;
    };

  for (const { label, createRouter } of [
    { label: '@uirouter/core', createRouter: createCoreRouter },
    ...runtimes,
  ]) {
    it(`reads a symbol-keyed field (${label})`, async () => {
      const row = { name: 'page', url: '/page', [AUTH]: true };

      assert.deepEqual(
        await answer(
          createRouter,
          [row],
          toLogin((state) => Boolean(state[AUTH])),
        ),
        LOGIN,
      );
    });

    it(`serves a mount with a route named like a relative one (${label})`, async () => {
      for (const name of ['.odd', '^odd'])
        assert.deepEqual(
          await answer(
            createRouter,
            [page, { name, url: '/odd' }],
            toLogin(auth),
          ),
          LOGIN,
        );
    });

    it(`runs past a factory listener that removes itself (${label})`, async () => {
      const once = listening(createRouter, ({ stateRegistry }) => {
        const off = stateRegistry.onStatesChanged((_event, states) => {
          if (states.some(({ name }) => name === 'page')) off();
        });
      });

      assert.deepEqual(await answer(once, [page], toLogin(auth)), LOGIN);
    });

    it(`runs for a transition a factory listener starts as the state registers (${label})`, async () => {
      let started: Promise<object> | undefined;

      const eager = listening(
        createRouter,
        ({ stateRegistry, stateService }) => {
          stateRegistry.onStatesChanged((_event, states) => {
            if (states.some(({ name }) => name === 'page'))
              started = stateService.go('page');
          });
        },
      );

      const router = await routerOn(on(eager));
      toLogin(auth)(router);
      router.stateRegistry.register({ ...declared });
      await started;

      assert.equal(router.globals.current.name, 'login');
    });

    it(`runs the hook a state is given after it registered (${label})`, async () => {
      const { stateRegistry, stateService } = await routerOn(on(createRouter));
      const ran: string[] = [];

      stateRegistry.register({
        ...declared,
        onEnter: () => {
          ran.push('old');
        },
      });
      stateRegistry.get('page')!.onEnter = () => {
        ran.push('new');
      };

      await stateService.go('page');

      assert.deepEqual(ran, ['new']);
    });

    it(`keeps a declaration two routers share with each (${label})`, async () => {
      const shared: Declared = {
        name: 'area.page',
        url: '/p',
        requiresAuth: true,
      };

      const first = (await routerOn(on(createRouter))).stateRegistry;
      const second = (await routerOn(on(createRouter))).stateRegistry;

      first.register(shared);
      second.register({ name: 'area', url: '/area' });
      second.register(shared);
      first.register({ name: 'area', url: '/area' });

      const states = [first, second].map((registry) =>
        registry.matcher.find('area.page')!,
      );

      assert.notEqual(states[0], states[1]);
      assert.deepEqual(states.map(auth), [true, true]);
    });

    it(`reads the router's own views and resolvables, never the declared (${label})`, async () => {
      const { stateRegistry } = await routerOn(on(createRouter));
      const views = {};

      stateRegistry.register({
        ...declared,
        views,
        resolvables: 'declared',
        lazyLoad: () => Promise.resolve({}),
        resolvePolicy: { when: 'EAGER' },
        onEnter: () => undefined,
      });
      const state = stateRegistry.matcher.find('page')!;

      assert.notEqual(state.views, views);
      assert.notEqual(state.resolvables, 'declared');
      assert.ok(state.lazyLoad && state.resolvePolicy && state.onEnter);
      assert.equal(String(state), 'page');
    });
  }

  it("misses a field named urlPattern, the runtime state's own member", async () => {
    const row = { ...page, urlPattern: 'mine' };

    const reads = toLogin(
      // SAFETY: the row declares it; the runtime's own holds a string or null.
      (state) => (state as { urlPattern?: string }).urlPattern === 'mine',
    );

    assert.deepEqual(await answer(createCoreRouter, [row], reads), LOGIN);

    for (const { createRouter } of runtimes)
      assert.deepEqual(await answer(createRouter, [row], reads), SHELL);
  });

  it('leaves a router whose states inherit their declarations as it is', () => {
    const router = createCoreRouter();
    const { register } = router.stateRegistry;
    const twice = withDeclaredFields(runtimeRouter(false)());
    // SAFETY: a state's prototype is an object.
    const linked = Object.getPrototypeOf(twice.stateRegistry.root()) as object;

    withDeclaredFields(router);
    withDeclaredFields(twice);

    assert.equal(router.stateRegistry.register, register);
    assert.equal(Object.getPrototypeOf(twice.stateRegistry.root()), linked);
  });

  const registries = [
    {
      on: 'another linked router',
      wrap: (router: UIRouter) => withDeclaredFields(router),
    },
    { on: 'a router the entry never saw', wrap: (router: UIRouter) => router },
  ];

  for (const { on: where, wrap } of registries)
    it(`gives $$state() the last state created, when a listener registers the declaration on ${where}`, () => {
      const shared: StateDeclaration = { name: 'page', url: '/page' };
      const first = withDeclaredFields(runtimeRouter(false)());
      const second = wrap(runtimeRouter(false)());

      first.stateRegistry.onStatesChanged(() => {
        second.stateRegistry.register(shared);
      });
      first.stateRegistry.register(shared);

      assert.equal(shared.$$state!(), registryOf(second).matcher.find('page'));
    });

  it('links no state of a router the entry never saw, when a listener registers the declaration there', () => {
    const shared = { name: 'page', url: '/page', requiresAuth: true };
    const router = withDeclaredFields(runtimeRouter(false)());
    const bare = runtimeRouter(false)();

    router.stateRegistry.onStatesChanged(() => {
      bare.stateRegistry.register(shared);
    });
    router.stateRegistry.register(shared);

    assert.equal(auth(registryOf(router).matcher.find('page')), true);
    assert.equal(auth(registryOf(bare).matcher.find('page')), false);
  });

  it('links no earlier state of a sealed declaration that fails to register', () => {
    const shared = { name: 'page', url: '/page', requiresAuth: true };
    const bare = runtimeRouter(false)();
    bare.stateRegistry.register(shared);
    Object.seal(shared);

    const { stateRegistry } = withDeclaredFields(runtimeRouter(false)());
    stateRegistry.register({ name: 'page' });
    assert.throws(() => stateRegistry.register(shared));

    assert.equal(auth(registryOf(bare).matcher.find('page')), false);
  });

  it("puts the state class's members and its own unset ones between a state and its declaration", () => {
    for (const { createRouter } of runtimes) {
      const router = createRouter();
      const registry = registryOf(router);

      const members = [
        ...Reflect.ownKeys(
          // SAFETY: a state is an instance of a class.
          Object.getPrototypeOf(router.stateRegistry.root()) as object,
        ),
        'views',
        'resolvables',
        '_initNode',
      ];

      const queued = { name: 'area.page', requiresAuth: true };
      const later = { name: 'page', requiresAuth: true };

      registry.register(queued);
      withDeclaredFields(router);
      registry.register({ name: 'area' });
      registry.register(later);

      for (const declaration of [queued, later]) {
        // SAFETY: a linked state's prototype is an object.
        const middle = Object.getPrototypeOf(
          registry.matcher.find(declaration.name),
        ) as object;

        assert.equal(Object.getPrototypeOf(middle), declaration);
        assert.deepEqual(Reflect.ownKeys(middle), members);
        assert.deepEqual(Object.keys(middle), []);
      }
    }
  });

  it('links a state once, before its builders run', () => {
    for (const createRouter of [runtimeRouter(true), floorRouter(true)]) {
      const registry = registryOf(withDeclaredFields(createRouter()));
      const linked: object[] = [];

      registry.decorator!('probe', (state) => {
        // SAFETY: a linked state's prototype is an object.
        linked.push(Object.getPrototypeOf(state) as object);

        return undefined;
      });
      registry.register({ ...page });

      assert.equal(linked.length, 1);
      assert.equal(
        Object.getPrototypeOf(registry.matcher.find('page')),
        linked[0],
      );
    }
  });

  it('links a queued state as it is created, and once', () => {
    for (const createRouter of [runtimeRouter(false), floorRouter(false)]) {
      const registry = registryOf(withDeclaredFields(createRouter()));
      const declaration: Declared = { ...page, ...{ parent: 'area' } };
      registry.register(declaration);

      const state = declaration.$$state!();
      const linked: unknown = Object.getPrototypeOf(state);
      assert.equal(auth(state), true);

      registry.register({ name: 'area', url: '' });
      assert.equal(Object.getPrototypeOf(state), linked);
    }
  });

  it('reads a state registered after setup installs viewsPlugin and a builder', () => {
    const workspace = withDeclaredFields(runtimeRouter(false)());
    workspace.plugin(viewsPlugin);

    const floor = withDeclaredFields(floorRouter(false)());
    floor.plugin(floorViews);

    for (const router of [workspace, floor]) {
      const registry = registryOf(router);
      registry.decorator!('probe', () => undefined);
      registry.register({ ...page, requiresAuth: false });
      registry.get('page')!.requiresAuth = true;

      assert.equal(auth(registry.matcher.find('page')), true);
    }
  });

  it('leaves $$state on a declaration as the runtime does', () => {
    const described = (router: UIRouter) => {
      const declaration = { name: 'page', url: '/page' };
      router.stateRegistry.register(declaration);

      return {
        ...Object.getOwnPropertyDescriptor(declaration, '$$state'),
        value: undefined,
      };
    };

    assert.deepEqual(
      described(withDeclaredFields(runtimeRouter(false)())),
      described(runtimeRouter(false)()),
    );
  });

  it('links a declaration sealed since an earlier registration', () => {
    const shared = { name: 'page', url: '/page', requiresAuth: true };
    runtimeRouter(false)().stateRegistry.register(shared);
    Object.seal(shared);

    const router = withDeclaredFields(runtimeRouter(false)());
    router.stateRegistry.register(shared);

    assert.equal(auth(registryOf(router).matcher.find('page')), true);
  });

  it('links a sealed declaration whose batch then throws', () => {
    const shared = { name: 'page', url: '/page', requiresAuth: true };
    runtimeRouter(false)().stateRegistry.register(shared);
    Object.seal(shared);

    const router = withDeclaredFields(runtimeRouter(false)());
    router.stateRegistry.register({ name: 'page.bad', url: '/{x:[}' });
    assert.throws(() => router.stateRegistry.register(shared));

    assert.equal(auth(registryOf(router).matcher.find('page')), true);
  });

  it('leaves a declaration that fails to register as it was', () => {
    const { stateRegistry } = withDeclaredFields(runtimeRouter(false)());
    const fresh = { name: 'page.**' };
    const used = { name: 'page', url: '/page' };
    runtimeRouter(false)().stateRegistry.register(used);
    stateRegistry.register({ name: 'page' });
    stateRegistry.register({
      name: 'page.**',
      lazyLoad: () => Promise.resolve({}),
    });

    for (const declaration of [fresh, used]) {
      const before = Object.getOwnPropertyDescriptors(declaration);

      assert.throws(() => stateRegistry.register(declaration));
      assert.deepEqual(Object.getOwnPropertyDescriptors(declaration), before);
    }
  });

  it('guards a route that declares a field the runtime calls on its own states', async () => {
    for (const { createRouter } of runtimes)
      assert.deepEqual(
        await answer(
          createRouter,
          [{ ...page, ...{ _initNode: 'mine' } }],
          toLogin(auth),
        ),
        LOGIN,
      );
  });

  it('leaves a router the entry never saw alone, when a declaration registers there too', () => {
    const shared = { name: 'page', url: '/page', requiresAuth: true };
    const wrapped = withDeclaredFields(runtimeRouter(false)());
    const bare = runtimeRouter(false)();

    wrapped.stateRegistry.register(shared);
    bare.stateRegistry.register(shared);

    const read = (router: SimulateRouter) =>
      auth(registryOf(router).matcher.find('page'));

    assert.equal(read(wrapped), true);
    assert.equal(read(bare), false);
  });

  it('takes the state itself as a target and as a url rule', () => {
    const takesState = <State>(router: StateTakingRouter<State>) => {
      router.stateRegistry.register(page);

      const state = router.stateRegistry.matcher.find('page')!;
      const { urlRuleFactory } = router.urlService!.rules!;

      assert.equal(auth(registryOf(router).matcher.find('page')), true);
      assert.equal(router.stateService.target(state).name(), 'page');
      assert.equal(urlRuleFactory.create(state).type, 'STATE');
    };

    takesState(withDeclaredFields(runtimeRouter(false)()));
    takesState(withDeclaredFields(floorRouter(false)()));
  });

  describe('whose states the factory registered', () => {
    const guard: Setup = ({ transitionService, stateService }) => {
      transitionService.onBefore(
        { to: (state?: CoreState) => auth(state) },
        () => stateService.target('login'),
      );
      // To the url-less state, which no url reaches.
      transitionService.onBefore(
        { to: (state?: CoreState) => state?.name === 'page' && !auth(state) },
        () => stateService.target('gate'),
      );
    };

    const waiting = { ...page, parent: 'area' };
    const area = { name: 'area', url: '' };

    type Factory = () => SimulateRouter;

    // One router per call, all built ahead: one to check, and one per request.
    const prebuilt = (createRouter: Factory): Factory => {
      const pool = Array.from({ length: 9 }, createRouter);

      return () => pool.pop()!;
    };

    const registering = (createRouter: Factory, state: () => Declared) =>
      listening(createRouter, ({ stateRegistry }) => {
        stateRegistry.register(state());
      });

    // What the factory does, and the mount's own routes that lead to the guarded state.
    const cases: {
      when: string;
      factory(createRouter: Factory): Factory;
      rows: RouteDeclaration[];
      setup?: Setup;
      url?: string;
      requests?: number;
    }[] = [
      {
        when: 'queues a state whose parent is a route',
        factory: (createRouter) =>
          registering(createRouter, () => ({ ...waiting })),
        rows: [area],
      },
      {
        when: 'queues a state whose parent a lazyLoad brings',
        factory: (createRouter) =>
          registering(createRouter, () => ({ ...page, name: 'area.page' })),
        rows: [],
        setup: (router) => {
          registryOf(router).register({
            name: 'area.**',
            url: '/area',
            lazyLoad: () =>
              Promise.resolve({ states: [{ name: 'area', url: '/area' }] }),
          });
          guard(router);
        },
        url: '/app/area/page',
      },
      {
        when: 'queues a state whose parent never arrives',
        factory: (createRouter) =>
          registering(createRouter, () => ({ ...waiting, name: 'orphan' })),
        rows: [page],
      },
      {
        when: 'registers a url-less state, which a hook targets',
        factory: (createRouter) =>
          registering(createRouter, () => ({
            name: 'gate',
            requiresAuth: true,
          })),
        rows: [{ name: 'page', url: '/page' }],
      },
      {
        when: 'returns routers built ahead, each with its own queued state',
        factory: (createRouter) =>
          prebuilt(registering(createRouter, () => ({ ...waiting }))),
        rows: [area],
        requests: 8,
      },
      {
        when: 'returns routers built ahead, which share one queued declaration',
        factory: (createRouter) => {
          const shared = { ...waiting };

          return prebuilt(registering(createRouter, () => shared));
        },
        rows: [area],
        requests: 8,
      },
      {
        when: 'registers the route on a side router',
        factory: (createRouter) => () => {
          registryOf(createRouter()).register(page);

          return createRouter();
        },
        rows: [page],
      },
      {
        when: 'wraps register, as a plugin may',
        factory: (createRouter) =>
          listening(createRouter, ({ stateRegistry }) => {
            const register = stateRegistry.register.bind(stateRegistry);
            stateRegistry.register = (state) => register(state);
          }),
        rows: [page],
      },
      {
        when: 'registers a state and removes it',
        factory: (createRouter) =>
          listening(createRouter, ({ stateRegistry }) => {
            stateRegistry.register({ ...page });
            stateRegistry.deregister('page');
          }),
        rows: [page],
      },
      {
        when: 'queues a state beside a route named like a relative one',
        factory: (createRouter) =>
          registering(createRouter, () => ({ ...waiting })),
        rows: [area, { name: '.odd', url: '/odd' }],
      },
    ];

    const routers = [
      { label: '@uirouter/core', createRouter: createCoreRouter },
      ...runtimes,
    ];

    for (const { when, factory, rows, requests = 1, ...rest } of cases)
      for (const { label, createRouter } of routers)
        it(`redirects when it ${when} (${label})`, async () => {
          const router = createServerRouter({
            mounts: {
              '/app': {
                routes: [...routes.slice(0, 2), ...rows],
                strategy: 'simulate',
                setup: rest.setup ?? guard,
              },
            },
            simulate: on(factory(createRouter)),
          });

          const verdicts = await Promise.all(
            Array.from({ length: requests }, () =>
              router.resolve(rest.url ?? '/app/page'),
            ),
          );

          assert.deepEqual(
            verdicts,
            Array.from({ length: requests }, () => LOGIN),
          );
        });

    for (const { label, createRouter } of routers)
      it(`refuses one that queues a state and returns the same router each time (${label})`, async () => {
        const queued = registering(createRouter, () => ({ ...waiting }))();

        const router = createServerRouter({
          mounts: {
            '/app': {
              routes: [...routes.slice(0, 2), area],
              strategy: 'simulate',
              setup: guard,
            },
          },
          simulate: on(() => queued),
        });

        await assert.rejects(
          router.resolve('/app/page'),
          /the factory returned a router that was returned before/,
        );
      });

    // A state builder copies a state's fields onto it, here before the entry sees the state.
    const probe = ({ stateRegistry }: DrivenRouter) => {
      stateRegistry.decorator!('probe', () => undefined);
    };

    const builders = [
      {
        from: "the mount's trailingSlash",
        mount: {
          config: { strict: false, trailingSlash: { pages: 'never' } },
        },
      },
      {
        from: "the mount's urlPattern",
        mount: { urlPattern: urlPatternCompiler },
      },
      { from: 'the factory', listen: probe },
    ] satisfies {
      from: string;
      mount?: object;
      listen?: (router: DrivenRouter) => void;
    }[];

    const edits: {
      when: string;
      declare(): { state: Declared; edit(router: SimulateRouter): void };
    }[] = [
      {
        when: 'whose field setup changes',
        declare: () => ({
          state: { ...waiting, requiresAuth: false },
          edit: (router) => {
            registryOf(router).get('page')!.requiresAuth = true;
          },
        }),
      },
      {
        when: 'whose getter answers otherwise later',
        declare: () => {
          let closed = false;

          return {
            state: {
              ...waiting,
              get requiresAuth() {
                return closed;
              },
            },
            edit: () => {
              closed = true;
            },
          };
        },
      },
      {
        when: 'whose getter gives a new array each time',
        declare: () => {
          let role = 'guest';

          return {
            state: {
              ...waiting,
              requiresAuth: false,
              get roles() {
                return [role];
              },
            },
            edit: () => {
              role = 'admin';
            },
          };
        },
      },
      {
        when: 'whose onEnter setup replaces',
        declare: () => ({
          state: { ...waiting, requiresAuth: false, onEnter: () => undefined },
          edit: (router) => {
            registryOf(router).get('page')!.onEnter = () =>
              router.stateService.target('login');
          },
        }),
      },
      {
        when: 'whose onEnter setup adds',
        declare: () => ({
          state: { ...waiting, requiresAuth: false },
          edit: (router) => {
            registryOf(router).get('page')!.onEnter = () =>
              router.stateService.target('login');
          },
        }),
      },
    ];

    const withBuilders = routers.filter(
      (router) => !('views' in router) || router.views,
    );

    const edited = (
      createRouter: Factory,
      { declare }: (typeof edits)[number],
      { mount, listen }: { mount?: object; listen?: typeof probe },
    ) => {
      let edit: (router: SimulateRouter) => void = () => undefined;

      return createServerRouter({
        mounts: {
          '/app': {
            ...mount,
            routes: [...routes.slice(0, 2), area],
            strategy: 'simulate',
            setup: (router) => {
              edit(router);
              router.transitionService.onBefore(
                {
                  to: (state?: CoreState) =>
                    auth(state) || Boolean(state?.roles?.includes('admin')),
                },
                () => router.stateService.target('login'),
              );
            },
          },
        },
        simulate: on(
          listening(createRouter, (router) => {
            const made = declare();
            ({ edit } = made);
            listen?.(router);
            router.stateRegistry.register(made.state);
          }),
        ),
      }).resolve('/app/page');
    };

    for (const { label, createRouter } of withBuilders)
      for (const builder of builders)
        for (const row of edits)
          it(`redirects on a queued state ${row.when}, with a builder from ${builder.from} (${label})`, async () => {
            assert.deepEqual(await edited(createRouter, row, builder), LOGIN);
          });

    for (const { label, createRouter } of routers) {
      it(`refuses a registered state with a url (${label})`, async () => {
        const factory = registering(createRouter, () => ({ ...page }));

        await assert.rejects(
          answer(factory, [], guard),
          /mount '\/app' couldn't build its router: .*state 'page' is already registered/,
        );
      });

      it(`shows a queued state's fields to the factory's listener (${label})`, async () => {
        const seen: boolean[] = [];

        const factory = listening(createRouter, ({ stateRegistry }) => {
          stateRegistry.onStatesChanged((_event, states) => {
            if (states.some(({ name }) => name === 'page'))
              seen.push(auth(stateRegistry.matcher.find('page')));
          });
          stateRegistry.register({ ...waiting });
        });

        await answer(factory, [area], guard);

        assert.deepEqual(seen, [true]);
      });

      it(`keeps the factory's patch of the registry class (${label})`, async () => {
        // SAFETY: a registry is an instance of its class.
        const registryClass = Object.getPrototypeOf(
          registryOf(createRouter()),
        ) as DrivenRouter['stateRegistry'];

        const { register } = registryClass;
        const names: (string | undefined)[] = [];

        const patched = function (
          this: DrivenRouter['stateRegistry'],
          state: Declared,
        ): void {
          names.push(state.name);
          register.call(this, state);
        };

        const factory = () => {
          registryClass.register = patched;

          return createRouter();
        };

        try {
          assert.deepEqual(await answer(factory, [page], guard), LOGIN);
          assert.equal(registryClass.register, patched);
          assert.ok(names.includes('page'));
        } finally {
          registryClass.register = register;
        }
      });
    }

    it("misses a later change to a url-less state registered after the factory's builder, as the docs list", async () => {
      const verdictOn = (createRouter: Factory) =>
        answer(
          listening(createRouter, (router) => {
            probe(router);
            router.stateRegistry.register({
              name: 'gate',
              requiresAuth: false,
            });
          }),
          [{ name: 'page', url: '/page' }],
          (router) => {
            registryOf(router).get('gate')!.requiresAuth = true;
            guard(router);
          },
        );

      assert.deepEqual(await verdictOn(createCoreRouter), LOGIN);

      for (const { createRouter } of runtimes.filter(({ views }) => views))
        assert.deepEqual(await verdictOn(createRouter), SHELL);
    });

    const change =
      (fields: Partial<Declared>) =>
      (router: SimulateRouter): void => {
        Object.assign(registryOf(router).get('page')!, fields);
      };

    const roleOf = (state: Guarded) => Boolean(state.roles?.includes('admin'));

    const onLogin =
      ({ stateService }: SimulateRouter) =>
      () =>
        stateService.target('login');

    // What a builder returns, writes or reads on a state the factory queued.
    const built: {
      when: string;
      queue(router: DrivenRouter): void;
      edit?(router: SimulateRouter): void;
      reads?(state: CoreState & { [AUTH]?: boolean }): boolean;
      gives?: typeof LOGIN | typeof SHELL;
    }[] = [
      {
        when: "a builder returned the field's value, which then changes",
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!('requiresAuth', auth);
          stateRegistry.register({ ...waiting });
        },
        edit: change({ requiresAuth: false }),
      },
      {
        when: 'a builder returned false, and the field then changes',
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!('requiresAuth', auth);
          stateRegistry.register({ ...waiting, requiresAuth: false });
        },
        edit: change({ requiresAuth: true }),
        gives: SHELL,
      },
      {
        when: 'a builder returned its onEnter, which is then removed',
        queue: (router) => {
          router.stateRegistry.decorator!('onEnter', ({ onEnter }) => onEnter);
          router.stateRegistry.register({
            ...waiting,
            requiresAuth: false,
            onEnter: onLogin(router),
          });
        },
        edit: change({ onEnter: undefined }),
      },
      {
        when: 'a builder returned no onEnter, which is then added',
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!('onEnter', ({ onEnter }) => onEnter);
          stateRegistry.register({ ...waiting, requiresAuth: false });
        },
        edit: (router) => {
          change({ onEnter: onLogin(router) })(router);
        },
        gives: SHELL,
      },
      {
        when: 'a builder defined the field over a getter',
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!('probe', (state) => {
            if (state.name === 'page')
              Object.defineProperty(state, 'requiresAuth', { value: true });

            return undefined;
          });
          stateRegistry.register({
            ...waiting,
            get requiresAuth() {
              return false;
            },
          });
        },
      },
      {
        when: 'a builder gave it its own field',
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!('requiresAuth', auth);
          stateRegistry.register({ ...waiting });
        },
        reads: (state) => Object.hasOwn(state, 'requiresAuth'),
      },
      {
        when: 'the factory wrote an equal value on it',
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!('probe', () => undefined);
          const declaration: Declared = { ...waiting };
          stateRegistry.register(declaration);
          Object.assign(declaration.$$state!(), { requiresAuth: true });
        },
        edit: change({ requiresAuth: false }),
      },
      {
        when: 'its field was NaN',
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!('probe', () => undefined);
          stateRegistry.register({ ...waiting, level: NaN });
        },
        edit: change({ level: 5 }),
        reads: ({ level }) => level === 5,
      },
      {
        when: 'the root state has the field too',
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!('probe', () => undefined);
          Object.assign(stateRegistry.matcher.find('')!, {
            requiresAuth: false,
          });
          stateRegistry.register({ ...waiting, requiresAuth: false });
        },
        edit: change({ requiresAuth: true }),
      },
      {
        when: "a builder wrote through the declaration's setter",
        queue: ({ stateRegistry }) => {
          let roles: readonly string[] = [];

          stateRegistry.decorator!('probe', (state) => {
            if (state.name === 'page')
              Object.assign(state, { roles: ['admin'] });

            return undefined;
          });
          stateRegistry.register({
            ...waiting,
            get roles() {
              return roles;
            },
            set roles(next) {
              roles = next;
            },
          });
        },
        reads: ({ self }) => roleOf(self),
      },
      {
        when: 'it has a getter, and a setter, that reads the state',
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!('probe', () => undefined);
          stateRegistry.register({
            ...waiting,
            get requiresAuth() {
              return 'includes' in this;
            },
            set requiresAuth(_next) {
              // Only so that the field has one.
            },
          });
        },
      },
      {
        when: 'a builder reads a symbol-keyed field',
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!(
            'probe',
            (state: CoreState & { [AUTH]?: boolean }) => state[AUTH],
          );
          stateRegistry.register({ ...waiting, ...{ [AUTH]: true } });
        },
        reads: (state) => 'probe' in state && state.probe === true,
      },
      {
        when: "a builder reads a class's getter",
        queue: ({ stateRegistry }) => {
          stateRegistry.decorator!('probe', auth);
          stateRegistry.register(
            Object.assign(new PageState(), { parent: 'area' }),
          );
        },
        reads: (state) => 'probe' in state && state.probe === true,
      },
    ];

    for (const { when, queue, edit, reads = auth, gives = LOGIN } of built)
      for (const { label, createRouter } of withBuilders)
        it(`answers a queued state as core does when ${when} (${label})`, async () => {
          assert.deepEqual(
            await answer(listening(createRouter, queue), [area], (router) => {
              edit?.(router);
              toLogin(reads)(router);
            }),
            gives,
          );
        });

    for (const { label, createRouter } of withBuilders)
      it(`rejects a builder's write over a field with only a getter (${label})`, async () => {
        const factory = listening(createRouter, ({ stateRegistry }) => {
          stateRegistry.decorator!('probe', (state) => {
            if (state.name === 'page')
              Object.assign(state, { requiresAuth: true });

            return undefined;
          });
          stateRegistry.register({
            ...waiting,
            get requiresAuth() {
              return false;
            },
          });
        });

        await assert.rejects(
          answer(factory, [area], toLogin(auth)),
          /couldn't build its router: .*only a getter/,
        );
      });

    for (const { label, createRouter } of routers)
      it(`gives $$state() the state of the router that built last, when routers share a queued declaration (${label})`, async () => {
        const shared = { ...waiting };

        const factory = prebuilt(registering(createRouter, () => shared));

        assert.deepEqual(
          await answer(
            factory,
            [area],
            byTransition(
              (transition) =>
                transition.to().$$state!() === transition.$to() &&
                auth(transition.to().$$state!()),
            ),
          ),
          LOGIN,
        );
      });

    it('keeps a field that a builder wrote over on a queued state', async () => {
      for (const { label, createRouter } of withBuilders) {
        const factory = listening(createRouter, ({ stateRegistry }) => {
          stateRegistry.decorator!('probe', (state) => {
            if (state.name === 'page')
              Object.assign(state, { requiresAuth: true });

            return undefined;
          });
          stateRegistry.register({ ...waiting, requiresAuth: false });
        });

        assert.deepEqual(
          await answer(factory, [area], toLogin(auth)),
          LOGIN,
          label,
        );
      }
    });

    // A queued state whose `roles` has a getter that gives a new array, and a setter.
    const settable = (
      createRouter: Factory,
      build?: (state: CoreState) => void,
    ) => {
      let roles = ['guest'];

      const factory = listening(createRouter, ({ stateRegistry }) => {
        stateRegistry.decorator!('probe', (state) => {
          if (state.name === 'page') build?.(state);

          return undefined;
        });
        stateRegistry.register({
          ...waiting,
          get roles() {
            return [...roles];
          },
          set roles(next) {
            roles = [...next];
          },
        });
      });

      return answer(factory, [area], (router) => {
        if (!build) registryOf(router).get('page')!.roles = ['admin'];

        toLogin(({ roles: held }) => Boolean(held?.includes('admin')))(router);
      });
    };

    it('keeps what a builder wrote through a setter on a queued state', async () => {
      for (const { label, createRouter } of withBuilders)
        assert.deepEqual(
          await settable(createRouter, (state) => {
            Object.assign(state, { roles: ['admin'] });
          }),
          LOGIN,
          label,
        );
    });

    it('shows a later write to a getter with a setter that gives a new array', async () => {
      for (const { label, createRouter } of withBuilders)
        assert.deepEqual(await settable(createRouter), LOGIN, label);
    });

    it("keeps what a builder set on a queued state, even the declaration's own views", async () => {
      for (const { label, createRouter } of withBuilders) {
        const views = { main: {} };
        let pooled: SimulateRouter | undefined;

        const factory = listening(createRouter, ({ stateRegistry }) => {
          // SAFETY: a 'views' builder returns the views.
          stateRegistry.decorator!('views', () => views);
          stateRegistry.register({ ...waiting, views });
        });

        await answer(factory, [area], (router) => {
          pooled = router;
        });
        assert.equal(
          registryOf(pooled!).matcher.find('page')!.views,
          views,
          label,
        );
      }
    });
  });

  it("reads a change to its parent's abstract", async () => {
    const rows = [
      { name: 'area', url: '' },
      { name: 'page', url: '/page', parent: 'area' },
    ];

    const setup: Setup = (router) => {
      registryOf(router).get('area')!.abstract = true;
      toLogin(({ parent }) => Boolean(parent?.abstract))(router);
    };

    assert.deepEqual(await answer(createCoreRouter, rows, setup), LOGIN);

    for (const { createRouter } of runtimes)
      assert.deepEqual(await answer(createRouter, rows, setup), LOGIN);
  });

  // A declaration without Object.prototype, as `routes` can't bring one: the mount copies each route.
  const bare = (fields: Declared): Declared =>
    // SAFETY: the fields, on no prototype.
    Object.assign(Object.create(null) as Declared, fields);

  // What a declaration's owner may do to it once it has registered.
  const lockdowns: {
    done: string;
    lock(declaration: Declared): Declared;
  }[] = [
    { done: 'frozen', lock: Object.freeze },
    { done: 'sealed', lock: Object.seal },
    { done: 'made non-extensible', lock: Object.preventExtensions },
  ];

  const lazyBare = ({ stateRegistry }: DrivenRouter) => {
    stateRegistry.register({
      name: 'area.**',
      url: '/area',
      lazyLoad: () =>
        Promise.resolve({
          states: [
            { name: 'area', url: '/area' },
            bare({ ...page, name: 'area.page' }),
          ],
        }),
    });
  };

  const bareCases: {
    from: string;
    queue?(router: DrivenRouter): void;
    register(router: DrivenRouter): void;
    url?: string;
  }[] = [
    {
      from: 'loaded by lazyLoad',
      register: lazyBare,
      url: '/app/area/page',
    },
    {
      from: 'registered in setup',
      register: ({ stateRegistry }) => {
        stateRegistry.register(bare(page));
      },
    },
    {
      from: 'queued by the factory',
      queue: ({ stateRegistry }) => {
        stateRegistry.register(bare({ ...page, ...{ parent: 'area' } }));
      },
      register: ({ stateRegistry }) => {
        stateRegistry.register({ name: 'area', url: '' });
      },
    },
    ...lockdowns.flatMap(({ done, lock }) => [
      {
        from: `registered in setup, then ${done}`,
        register: ({ stateRegistry }: DrivenRouter) => {
          const declaration = bare(page);
          stateRegistry.register(declaration);
          lock(declaration);
        },
      },
      {
        from: `loaded by lazyLoad, then ${done} by a listener`,
        register: (router: DrivenRouter) => {
          router.stateRegistry.onStatesChanged((event, states) => {
            // Not the one that loads it, whose lazyLoad the router then removes.
            if (event === 'registered')
              states
                .filter(({ name }) => name!.endsWith('page'))
                .forEach((state) => lock(state));
          });
          lazyBare(router);
        },
        url: '/app/area/page',
      },
    ]),
  ];

  const bareReads = {
    'state.requiresAuth': (state: CoreState) => auth(state),
    'state.self.requiresAuth': ({ self }: CoreState) => auth(self),
    "'requiresAuth' in state": (state: CoreState) => 'requiresAuth' in state,
  };

  for (const { from, queue, register, url = '/app/page' } of bareCases)
    for (const [reads, matches] of Object.entries(bareReads))
      for (const { label, createRouter } of [
        { label: '@uirouter/core', createRouter: createCoreRouter },
        ...runtimes,
      ])
        it(`reads ${reads} of a declaration with no prototype, ${from} (${label})`, async () => {
          const verdict = await createServerRouter({
            mounts: {
              '/app': {
                routes: routes.slice(0, 2),
                strategy: 'simulate',
                setup(router) {
                  // SAFETY: setup gets the mount's whole router.
                  register(router as DrivenRouter);
                  router.transitionService.onBefore(
                    {
                      to: (state?: CoreState) =>
                        Boolean(state?.name.endsWith('page')) &&
                        matches(state!),
                    },
                    () => router.stateService.target('login'),
                  );
                },
              },
            },
            simulate: on(listening(createRouter, (router) => queue?.(router))),
          }).resolve(url);

          assert.deepEqual(verdict, LOGIN);
        });

  for (const when of ['before it registers', 'while it waits for its parent'])
    it(`rejects a mount whose declaration with no prototype is sealed ${when}, as the docs list`, async () => {
      const verdictOn = (createRouter: () => SimulateRouter) => {
        const waits = when !== 'before it registers';
        let declaration: Declared = {};

        return answer(
          listening(createRouter, ({ stateRegistry }) => {
            declaration = bare({ ...page, ...(waits && { parent: 'area' }) });

            if (waits) stateRegistry.register(declaration);
          }),
          [],
          (router) => {
            Object.seal(declaration);
            registryOf(router).register(
              waits ? { name: 'area', url: '' } : declaration,
            );
            toLogin(auth)(router);
          },
        );
      };

      assert.deepEqual(await verdictOn(createCoreRouter), LOGIN);

      for (const { label, createRouter } of runtimes)
        await assert.rejects(
          verdictOn(createRouter),
          /mount '\/app' couldn't build its router: .*invalid 'what' in when\(\)/,
          label,
        );
    });

  const lazyArea = (
    { stateRegistry }: DrivenRouter,
    children: readonly Declared[],
  ) => {
    stateRegistry.register({
      name: 'area.**',
      url: '/area',
      lazyLoad: () =>
        Promise.resolve({
          states: [{ name: 'area', url: '/area' }, ...children],
        }),
    });
  };

  const sealedMisses: {
    when: string;
    queue?(router: DrivenRouter): Declared;
    load(router: DrivenRouter, queued?: Declared): void;
  }[] = [
    {
      when: 'sealed before lazyLoad returns it',
      load: (router) => {
        lazyArea(router, [
          Object.seal(
            bare({ ...page, ...{ parent: 'area' }, $$state: undefined }),
          ),
        ]);
      },
    },
    {
      when: 'sealed while it waits for a parent that lazyLoad brings',
      queue: ({ stateRegistry }) => {
        const declaration = bare({ ...page, ...{ parent: 'area' } });
        stateRegistry.register(declaration);

        return declaration;
      },
      load: (router, queued) => {
        Object.seal(queued);
        lazyArea(router, []);
      },
    },
  ];

  for (const { when, queue, load } of sealedMisses)
    it(`misses a guard on a declaration with no prototype ${when}, as the docs list`, async () => {
      const verdictOn = (createRouter: () => SimulateRouter) => {
        let queued: Declared | undefined;

        return createServerRouter({
          mounts: {
            '/app': {
              routes: routes.slice(0, 2),
              strategy: 'simulate',
              setup(router) {
                // SAFETY: setup gets the mount's whole router.
                load(router as DrivenRouter, queued);
                toLogin(auth)(router);
              },
            },
          },
          simulate: on(
            listening(createRouter, (router) => {
              queued = queue?.(router);
            }),
          ),
        }).resolve('/app/area/page');
      };

      assert.deepEqual(await verdictOn(createCoreRouter), LOGIN);

      for (const { label, createRouter } of runtimes)
        assert.deepEqual(await verdictOn(createRouter), SHELL, label);
    });

  for (const internal of ['_compileState', '_create', '_states'])
    it(`rejects on a runtime without ${internal}, naming the version it needs`, async () => {
      for (const { createRouter } of runtimes) {
        const factory = () => {
          const router = createRouter();

          Object.defineProperty(
            internal === '_compileState' ? router : registryOf(router),
            internal,
            { value: undefined },
          );

          return router;
        };

        await assert.rejects(
          answer(factory, [page], toLogin(auth)),
          /mount '\/app' couldn't build its router: .*needs ui-router-runtime 0\.10\.0 or later/,
        );
      }
    });

  // The README's list: core redirects, and the runtime answers the shell.
  const queuedMisses: {
    when: string;
    views?: boolean;
    queue?(router: DrivenRouter, declaration: Declared): void;
    setup(router: DrivenRouter, declaration: Declared): void;
  }[] = [
    {
      when: 'calls $$state() on a declaration that is still queued',
      queue: ({ stateRegistry }, declaration) => {
        stateRegistry.register(declaration);
      },
      setup: (router, declaration) => {
        router.stateRegistry.register({ ...page });
        toLogin(() => auth(declaration.$$state!()))(router);
      },
    },
    {
      when: 'is an onEnter that setup gives the state, without viewsPlugin',
      views: false,
      setup: ({ stateRegistry, stateService }) => {
        stateRegistry.register({ ...page });
        Object.assign(stateRegistry.matcher.find('page')!, {
          onEnter: () => stateService.target('login'),
        });
      },
    },
    {
      when: "reads the parent of a queued state whose declaration's parent changed",
      queue: ({ stateRegistry }, declaration) => {
        stateRegistry.register(
          Object.assign(declaration, { name: 'page', parent: 'before' }),
        );
      },
      setup: (router, declaration) => {
        Object.assign(declaration, { parent: 'after' });
        router.stateRegistry.register({ name: 'after', url: '' });
        router.stateRegistry.register({ name: 'before', url: '' });
        toLogin(({ parent }) => parent?.name === 'after')(router);
      },
    },
  ];

  for (const { when, views, queue, setup } of queuedMisses)
    it(`misses a guard that ${when}, as the docs list`, async () => {
      const verdictOn = (createRouter: () => SimulateRouter) => {
        let declaration: Declared = {};

        return answer(
          listening(createRouter, (router) => {
            declaration = { ...page, name: 'queued', ...{ parent: 'never' } };
            queue?.(router, declaration);
          }),
          [],
          (router) => {
            // SAFETY: setup gets the mount's whole router.
            setup(router as DrivenRouter, declaration);
          },
        );
      };

      assert.deepEqual(await verdictOn(createCoreRouter), LOGIN);

      for (const runtime of runtimes)
        assert.deepEqual(
          await verdictOn(runtime.createRouter),
          views === undefined || runtime.views === views ? SHELL : LOGIN,
          runtime.label,
        );
    });

  it('misses a change to a queued state when setup installs viewsPlugin and a builder, as the docs list', async () => {
    const verdictOn = (
      createRouter: () => SimulateRouter,
      install: (router: DrivenRouter) => void,
    ) =>
      answer(
        listening(createRouter, ({ stateRegistry }) => {
          stateRegistry.register({
            ...page,
            requiresAuth: false,
            ...{ parent: 'area' },
          });
        }),
        [],
        (router) => {
          // SAFETY: setup gets the mount's whole router.
          const driven = router as DrivenRouter;
          install(driven);
          driven.stateRegistry.decorator!('probe', () => undefined);
          driven.stateRegistry.register({ name: 'area', url: '' });
          driven.stateRegistry.get('page')!.requiresAuth = true;
          toLogin(auth)(router);
        },
      );

    assert.deepEqual(await verdictOn(createCoreRouter, () => undefined), LOGIN);

    for (const [createRouter, withViews, plugin] of [
      [runtimeRouter(false), runtimeRouter(true), viewsPlugin],
      [floorRouter(false), floorRouter(true), floorViews],
    ] as const) {
      assert.deepEqual(
        await verdictOn(createRouter, (router) => {
          // SAFETY: each router gets its own version's plugin.
          router.plugin(plugin as never);
        }),
        SHELL,
      );
      assert.deepEqual(await verdictOn(withViews, () => undefined), LOGIN);
    }
  });

  // Each asks which fields a state has, not what they hold.
  const membership: { reads: string; setup: Setup }[] = [
    {
      reads: "'field' in state, for a field added since",
      setup: (router) => {
        registryOf(router).get('page')!.requiresAuth = true;
        toLogin((state) => 'requiresAuth' in state)(router);
      },
    },
    {
      reads: 'for…in over the state, for a field added since',
      setup: (router) => {
        registryOf(router).get('page')!.requiresAuth = true;
        toLogin((state) => {
          const keys: string[] = [];

          for (const key in state) keys.push(key);

          return keys.includes('requiresAuth');
        })(router);
      },
    },
    {
      reads: "!('field' in state), for a field deleted since",
      setup: (router) => {
        Reflect.deleteProperty(registryOf(router).get('page')!, 'public');
        toLogin((state) => !('public' in state))(router);
      },
    },
    {
      reads: 'declaration.isPrototypeOf(state)',
      setup: toLogin((state) =>
        Object.prototype.isPrototypeOf.call(state.self, state),
      ),
    },
  ];

  for (const { reads, setup } of membership)
    it(`runs a guard that reads ${reads}`, async () => {
      const row = { ...{ public: true }, name: 'page', url: '/page' };

      assert.deepEqual(await answer(createCoreRouter, [row], setup), LOGIN);

      for (const { createRouter } of runtimes)
        assert.deepEqual(await answer(createRouter, [row], setup), LOGIN);
    });

  it("runs a declaration's own accessor on the state, and keeps a write there", () => {
    for (const router of [
      createCoreRouter(),
      withDeclaredFields(runtimeRouter(false)()),
      withDeclaredFields(floorRouter(false)()),
    ]) {
      const registry = registryOf(router);

      registry.register({
        name: 'page',
        get requiresAuth() {
          // A member only the state has.
          return 'includes' in this;
        },
      });
      registry.register({ name: 'other', requiresAuth: false });

      const state = registry.matcher.find('page')!;
      const other = registry.matcher.find('other')!;

      assert.equal(auth(state), true);
      Object.assign(other, { requiresAuth: true });
      assert.equal(auth(other), true);
      assert.equal(auth(other.self), false);
      assert.ok(Object.hasOwn(other, 'requiresAuth'));
    }
  });

  // What a core state or param holds that a runtime one doesn't, as the README lists.
  interface CoreData extends CoreState {
    readonly params: {
      readonly id: {
        readonly raw?: boolean;
        readonly array?: boolean;
        readonly replace?: readonly object[];
        readonly config?: object;
      };
    };
    readonly _initNode?: string;
  }

  const coreData = {
    'params.id.raw': ({ params }) => params.id.raw === true,
    'params.id.array': ({ params }) => params.id.array === false,
    'params.id.replace': ({ params }) => Array.isArray(params.id.replace),
    'params.id.config': ({ params }) => Boolean(params.id.config),
    'resolvables, without resolvesPlugin': (state) =>
      Array.isArray(state.resolvables),
    _initNode: (state) => state._initNode === 'mine',
  } satisfies Record<string, (state: CoreData) => boolean>;

  for (const [reads, matches] of Object.entries(coreData))
    it(`doesn't run a guard that reads state.${reads}, as core does`, async () => {
      const row = {
        ...{ _initNode: 'mine' },
        name: 'page',
        url: '/page',
        params: { id: { value: 'a', raw: true } },
      };

      const guard = toLogin((state) =>
        // SAFETY: the members core has; the runtime's lack them.
        matches(state as CoreData),
      );

      assert.deepEqual(await answer(createCoreRouter, [row], guard), LOGIN);

      for (const { createRouter } of runtimes)
        assert.deepEqual(await answer(createRouter, [row], guard), SHELL);
    });

  it("redirects every request on a client guard's browser-only state, and reads locals instead", async () => {
    const session = { loggedIn: false };

    for (const { createRouter } of runtimes) {
      assert.deepEqual(
        await answer(
          createRouter,
          [page],
          toLogin((state) => auth(state) && !session.loggedIn),
        ),
        LOGIN,
      );

      const router = createServerRouter({
        mounts: {
          '/app': {
            routes,
            strategy: 'simulate',
            setup({ transitionService, stateService }) {
              transitionService.onBefore(
                { to: (state?: CoreState) => auth(state) },
                (transition) =>
                  locals(transition)?.authenticated
                    ? undefined
                    : stateService.target('login'),
              );
            },
          },
        },
        simulate: on(createRouter),
      });

      const ask = (authenticated: boolean) =>
        router.resolve('/app/page', { locals: () => ({ authenticated }) });

      assert.deepEqual(await ask(false), LOGIN);
      assert.deepEqual(await ask(true), SHELL);
    }
  });
});
