import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { UIRouter } from 'ui-router-runtime';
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
import { createServerRouter } from '../src/index.ts';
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

// A guard that reads a route's own fields runs on a runtime router as on core: with viewsPlugin through the copy the runtime makes once any builder is registered, without it through the entry's own. Each also runs on the published floor of the peer range.

interface Guarded {
  readonly requiresAuth?: boolean;
}

// What a JavaScript guard, or one shared with a core client, can reach past the types setup promises.
interface CoreState extends SimulateState, Guarded {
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

interface Declared extends SimulateStateDeclaration, Guarded {
  url?: string;
  lazyLoad?: () => Promise<{ states?: Declared[] }>;
  resolvePolicy?: object;
  views?: object;
  resolvables?: string;
  onEnter?: () => void;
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

// The pooled router behind setup's narrow type.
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
      builder: (state: CoreState) => undefined,
    ): () => void;
    onStatesChanged(listener: () => void): () => void;
  };
  readonly stateService: SimulateRouter['stateService'] & {
    go(name: string): Promise<object>;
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
    simulate: on(runtimeRouter(false)),
  },
  { name: 'ui-router-runtime', views: true, simulate: on(runtimeRouter(true)) },
  {
    name: 'its published floor',
    views: false,
    simulate: on(floorRouter(false)),
  },
  { name: 'its published floor', views: true, simulate: on(floorRouter(true)) },
].map((each) => ({
  ...each,
  label: `${each.name}, ${each.views ? 'with' : 'without'} viewsPlugin`,
}));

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
  // SAFETY: setup gets the whole pooled router.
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
const coreOnly: { reads: string; setup: Setup }[] = [
  { reads: 'state.root', setup: byState((state) => Boolean(state.root)) },
  { reads: 'state.root()', setup: byState((state) => Boolean(state.root!())) },
  { reads: 'state.fqn()', setup: byState((state) => state.fqn!() === 'page') },
  { reads: 'state.is()', setup: byState((state) => state.is!('page')) },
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

  for (const { label, simulate } of runtimes) {
    for (const { reads, setup } of everywhere)
      it(`${reads}: redirects on ${label}`, async () => {
        assert.deepEqual(await verdict(simulate, setup), LOGIN);
      });

    for (const { reads, setup } of coreOnly)
      it(`${reads}, which only core has: answers the shell on ${label}`, async () => {
        assert.deepEqual(await verdict(simulate, setup), SHELL);
      });
  }

  it('runs on a core router the factory builds', async () => {
    assert.deepEqual(await verdict(on(createCoreRouter), byState(auth)), LOGIN);
  });
});

// A mount's pooled router, with home and login registered.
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

  // SAFETY: setup gets the whole pooled router.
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
    when: 'the child of the state that declares it, which inherits only data',
    name: 'page.child',
    carries: false,
    prepare: ({ stateRegistry }) => {
      stateRegistry.register({ ...declared });
      stateRegistry.register({ name: 'page.child', url: '/child' });
    },
  },
];

describe("a state's own field, read on a pooled router", () => {
  for (const { label, simulate } of [
    { label: '@uirouter/core', simulate: core },
    ...runtimes,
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
    ...runtimes.filter(({ views }) => views),
  ])
    it(`shows in a builder (${label})`, async () => {
      const { stateRegistry } = await routerOn(simulate);
      const seen: boolean[] = [];

      stateRegistry.decorator!('probe', (state) => {
        seen.push(auth(state));

        return undefined;
      });
      stateRegistry.register({ ...declared });

      assert.deepEqual(seen, [true]);
    });
});

// Where a runtime router without viewsPlugin has only the entry's own copy.
describe("what a router's own copy of the fields leaves out", () => {
  const landing = async (simulate: SimulateLoader) => {
    const router = await routerOn(simulate);
    const { stateRegistry, stateService } = router;
    byState(auth)(router);
    stateRegistry.register({ name: 'page.bad', url: '/{x:[}' });
    assert.throws(() => stateRegistry.register({ ...declared }));
    await stateService.go('page');

    return router.globals.current.name;
  };

  it('guards a state whose batch then throws on core', async () => {
    assert.equal(await landing(core), 'login');
  });

  for (const { label, views, simulate } of runtimes)
    it(`${views ? 'guards' : 'misses'} a state whose batch then throws (${label})`, async () => {
      assert.equal(await landing(simulate), views ? 'login' : 'page');
    });

  // Registered apart: a mount with setup rejects a route that declares a state hook.
  const read = async (simulate: SimulateLoader) => {
    const { stateRegistry } = await routerOn(simulate);

    stateRegistry.register({
      ...declared,
      lazyLoad: () => Promise.resolve({}),
      resolvePolicy: { when: 'EAGER' },
      onEnter: () => undefined,
      onExit: () => undefined,
      onRetain: () => undefined,
      views: {},
      resolvables: 'declared',
    });
    const state = stateRegistry.matcher.find('page')!;

    return {
      lazyLoad: Boolean(state.lazyLoad),
      resolvePolicy: Boolean(state.resolvePolicy),
      hooks: [state.onEnter, state.onExit, state.onRetain].map(Boolean),
      views: Boolean(state.views),
      resolvables: state.resolvables === 'declared',
    };
  };

  it('reads lazyLoad, resolvePolicy and the state hooks off the state on core', async () => {
    assert.deepEqual(await read(core), {
      lazyLoad: true,
      resolvePolicy: true,
      hooks: [true, true, true],
      views: false,
      resolvables: false,
    });
  });

  for (const { label, views, simulate } of runtimes) {
    it(`reads ${views ? 'all but lazyLoad' : 'none of them'} (${label})`, async () => {
      assert.deepEqual(await read(simulate), {
        lazyLoad: false,
        resolvePolicy: views,
        hooks: [views, views, views],
        views: false,
        resolvables: false,
      });
    });

    it(`keeps a field as it was when the state registered (${label})`, async () => {
      const { stateRegistry } = await routerOn(simulate);
      stateRegistry.register({ ...declared });
      const state = stateRegistry.matcher.find('page')!;
      Object.assign(state.self, { requiresAuth: false });

      assert.deepEqual([auth(state), auth(state.self)], [true, false]);
    });
  }

  it('shows a later edit of the declaration on core', async () => {
    const { stateRegistry } = await routerOn(core);
    stateRegistry.register({ ...declared });
    const state = stateRegistry.matcher.find('page')!;
    Object.assign(state.self, { requiresAuth: false });

    assert.equal(auth(state), false);
  });
});
