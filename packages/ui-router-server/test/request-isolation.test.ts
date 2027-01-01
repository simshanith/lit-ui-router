import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { StateDeclaration, Transition, UIRouter } from '@uirouter/core';

import type { RouteDeclaration, ServerRouter, Verdict } from '../src/index.ts';
import type { UrlPatternCompiler } from '../src/redirects.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import type { UrlPatternRouter } from '../src/url-pattern-client.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { createRuntimeServerRouter, simulateEntry } from './router-kind.ts';
import { createServerRouter, simulate } from './server-router.ts';

const routes: RouteDeclaration[] = [
  { name: 'page', url: '/page' },
  { name: 'open', url: '/open' },
  { name: 'secret', url: '/secret' },
  { name: 'login', url: '/login' },
  { name: 'user', url: '/user/:id' },
];

const SHELL: Verdict = { kind: 'shell', mount: '/app' };

const found = (path: string): Verdict => ({
  kind: 'redirect',
  mount: '/app',
  location: `/app${path}`,
  status: 302,
});

interface Gate {
  readonly opened: Promise<void>;
  open(): void;
}

const gate = (): Gate => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));

  return { opened, open };
};

// Lets every navigation that waits on nothing but promises settle.
const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 200; turn++) await Promise.resolve();
};

// SAFETY: these specs call only members both routers have.
const asCore = (router: UrlPatternRouter): UIRouter => router as UIRouter;

// A plugin that only runs `install`; a declaration, as `plugin()` calls it with `new`.
const pluginOf = (install: (router: UIRouter) => void) =>
  function plugin(router: UrlPatternRouter) {
    install(asCore(router));

    return { name: 'installed', dispose: () => {} };
  };

const ignored = (navigation: Promise<unknown>): void => {
  navigation.catch(() => {});
};

const go = (
  { router }: Transition,
  ...target: Parameters<UIRouter['stateService']['go']>
): void => ignored(router.stateService.go(...target));

// What the hooks of a test wait for, and what they report.
interface Steps {
  /** Opened once the first request has answered. */
  readonly late: Gate;
  /** Holds the second request's hook. */
  readonly held: Gate;
  /** Opened as the second request's hook starts. */
  readonly entered: Gate;
}

interface Served extends Steps {
  readonly router: ServerRouter;
}

// Sends a request for the guarded state to login, once `held` opens.
const guard = (
  { transitionService }: UIRouter,
  { held, entered }: Steps,
): void => {
  transitionService.onBefore({ to: 'secret' }, async (transition) => {
    entered.open();
    await held.opened;

    return transition.router.stateService.target('login');
  });
};

// Holds a request for login, which is a page.
const hold = (
  { transitionService }: UIRouter,
  { held, entered }: Steps,
): void => {
  transitionService.onBefore({ to: 'login' }, async () => {
    entered.open();
    await held.opened;
  });
};

const serve = (setup: (router: UIRouter, steps: Steps) => void): Served => {
  const steps = { late: gate(), held: gate(), entered: gate() };

  const router = createServerRouter({
    mounts: {
      '/app': {
        routes,
        strategy: 'simulate',
        // SAFETY: setup gets the mount's whole router; SimulateRouter leaves most of it out.
        setup: (built) => setup(built as UIRouter, steps),
      },
    },
  });

  return { ...steps, router };
};

// The page's hook runs `leave` once its request has answered, without holding the request.
const leaving = (
  leave: (transition: Transition) => void,
  second: typeof guard,
): Served =>
  serve((router, steps) => {
    router.transitionService.onStart({ to: 'page' }, (transition) => {
      void steps.late.opened.then(() => leave(transition));
    });
    second(router, steps);
  });

// The second request, with what the first left running let go while the second is in its hook.
const during = async (
  { router, late, held, entered }: Served,
  path: string,
): Promise<Verdict> => {
  const verdict = router.resolve(path);
  // The verdict too, so a request whose hook never runs fails its test instead of hanging it.
  await Promise.race([entered.opened, verdict]);
  late.open();
  await settled();
  held.open();

  return verdict;
};

describe('a navigation a hook leaves running', () => {
  it("leaves the next request its guard's answer", async () => {
    const served = serve((router, steps) => {
      router.transitionService.onStart({ to: 'page' }, async (transition) => {
        go(transition, 'open');
        await steps.late.opened;
      });
      guard(router, steps);
    });

    assert.deepEqual(await served.router.resolve('/app/page'), found('/open'));
    assert.deepEqual(await during(served, '/app/secret'), found('/login'));
  });

  it('leaves the next request its page', async () => {
    const served = leaving((from) => go(from, 'user', { id: '42' }), hold);

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    assert.deepEqual(await during(served, '/app/login'), SHELL);
  });

  it("leaves the next request its guard's answer, keeping the url", async () => {
    const served = leaving(
      (from) => go(from, 'open', {}, { location: false }),
      guard,
    );

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    assert.deepEqual(await during(served, '/app/secret'), found('/login'));
  });

  it("leaves the next request its guard's answer, held by a hook of its own", async () => {
    const served = serve((router, steps) => {
      router.transitionService.onStart({ to: 'page' }, (transition) =>
        go(transition, 'user', { id: '42' }),
      );
      router.transitionService.onBefore(
        { to: 'user' },
        () => steps.late.opened,
      );
      guard(router, steps);
    });

    await served.router.resolve('/app/page');
    assert.deepEqual(await during(served, '/app/secret'), found('/login'));
  });

  it("leaves the next request its guard's answer, settling between the two", async () => {
    let admitted = true;
    let guarded = 0;

    const served = leaving(
      (from) => go(from, 'secret'),
      ({ transitionService, stateService }) => {
        transitionService.onBefore({ to: 'secret' }, () => {
          guarded += 1;

          return admitted ? undefined : stateService.target('login');
        });
      },
    );

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    served.late.open();
    await settled();
    assert.equal(guarded, 1);
    admitted = false;

    assert.deepEqual(
      await served.router.resolve('/app/secret'),
      found('/login'),
    );
    assert.equal(guarded, 2);
  });

  it("leaves the next request its guard's answer, failing", async () => {
    const served = leaving(
      (from) => go(from, 'user', { id: '42' }),
      (router, steps) => {
        router.transitionService.onBefore({ to: 'user' }, () => {
          throw new Error('boom');
        });
        guard(router, steps);
      },
    );

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    assert.deepEqual(await during(served, '/app/secret'), found('/login'));
  });

  it('leaves the next request its page, as a redirect', async () => {
    const served = leaving((from) => {
      const target = from.router.stateService.target('user', { id: '42' });
      ignored(from.redirect(target).run());
    }, hold);

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    assert.deepEqual(await during(served, '/app/login'), SHELL);
  });

  it('leaves the next request its page, as a url change alone', async () => {
    const served = leaving((from) => {
      from.router.urlService.url('/user/42');
    }, hold);

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    assert.deepEqual(await during(served, '/app/login'), SHELL);
  });
});

describe('a navigation left running on a mount without setup', () => {
  type Leave = (router: UIRouter) => void;

  // A route with the members an app's own state adds.
  type Row = RouteDeclaration &
    Pick<
      StateDeclaration,
      | 'resolve'
      | 'resolvePolicy'
      | 'lazyLoad'
      | 'onEnter'
      | 'onExit'
      | 'onRetain'
    >;

  interface Source {
    /** The page's own members. */
    readonly page?: Partial<Row>;
    /** Runs on each router, through the mount's urlPattern option. */
    readonly plugin?: Leave;
    /** Runs on each router as the factory builds it. */
    readonly factory?: Leave;
  }

  // A mount whose `slow` page holds its request; `later` runs on a router once `late` opens.
  const serveRoutes = (
    source: (later: Leave) => Source,
    later: Leave,
    rows: Row[] = [],
  ): Served => {
    const steps = { late: gate(), held: gate(), entered: gate() };

    const { page, plugin, factory } = source((router) => {
      void steps.late.opened.then(() => later(router));
    });

    const urlPattern: UrlPatternCompiler | undefined = plugin && {
      ...urlPatternCompiler,
      plugin: pluginOf(plugin),
    };

    const slow: Row = {
      name: 'slow',
      url: '/slow',
      resolve: [
        {
          token: 'held',
          resolveFn: () => {
            steps.entered.open();

            return steps.held.opened;
          },
        },
      ],
    };

    const mounted: Row[] = routes.map((route) =>
      route.name === 'page' ? { ...route, ...page } : route,
    );

    const router = createServerRouter({
      mounts: {
        '/app': {
          routes: [...mounted, slow, ...rows],
          strategy: 'simulate',
          urlPattern,
        },
      },
      simulate: factory
        ? () =>
            Promise.resolve({
              simulateStrategy: createSimulateStrategy(() => {
                const built = createRuntimeServerRouter();
                factory(asCore(built));

                return built;
              }),
            })
        : simulate,
    });

    return { ...steps, router };
  };

  const toUser: Leave = ({ stateService }) =>
    ignored(stateService.go('user', { id: '42' }));

  const fromPage =
    (later: Leave) =>
    (transition: Transition): void =>
      later(transition.router);

  const resolving = (later: Leave, when: 'EAGER' | 'LAZY'): Partial<Row> => ({
    resolvePolicy: { when },
    resolve: [
      {
        token: 'left',
        deps: ['$transition$'],
        resolveFn: fromPage(later),
      },
    ],
  });

  const ownMembers: [string, (later: Leave) => Partial<Row>][] = [
    ['an eager resolve', (later) => resolving(later, 'EAGER')],
    ['a lazy resolve', (later) => resolving(later, 'LAZY')],
    ['onEnter', (later) => ({ onEnter: fromPage(later) })],
    [
      'lazyLoad',
      (later) => ({
        lazyLoad: (transition) => {
          later(transition.router);

          return Promise.resolve({});
        },
      }),
    ],
  ];

  // What a plugin or a factory can put on a router, each acting once.
  const additions: [string, (later: Leave) => Leave][] = [
    [
      'a hook',
      (later) => (router) => {
        router.transitionService.onSuccess({ to: 'page' }, () => later(router));
      },
    ],
    [
      'a wrapped create()',
      (later) => (router) => {
        const { transitionService } = router;
        const create = transitionService.create.bind(transitionService);

        transitionService.create = (...args) => {
          later(router);

          return create(...args);
        };
      },
    ],
    [
      'a hook a wrapped create() adds',
      (later) => (router) => {
        const { transitionService } = router;
        const create = transitionService.create.bind(transitionService);

        transitionService.create = (...args) => {
          transitionService.onSuccess({ to: 'page' }, () => later(router));

          return create(...args);
        };
      },
    ],
    [
      'a state decorator',
      (later) => (router) => {
        router.stateRegistry.decorator('data', (state, parent) => {
          if (state.name === 'page') later(router);

          // oxlint-disable-next-line typescript/no-unsafe-return -- a state's data is core's `any`
          return parent?.(state);
        });
      },
    ],
  ];

  const onFirst = (add: Leave): Leave => {
    let first = true;

    return (router) => {
      if (first) add(router);
      first = false;
    };
  };

  const sources: [string, (later: Leave) => Source][] = [
    ...ownMembers.map(([name, page]): (typeof sources)[number] => [
      `the route's ${name}`,
      (later) => ({ page: page(later) }),
    ]),
    ...additions.flatMap(([name, add]): typeof sources => [
      [
        `${name} from the mount's plugin`,
        (later) => ({ plugin: add(onFirst(later)) }),
      ],
      ...(simulateEntry() === 'simulate-router'
        ? ([
            [
              `${name} from the factory`,
              (later) => ({ factory: add(onFirst(later)) }),
            ],
            [
              `${name} from a plugin the factory installs`,
              (later) => {
                const plugin = pluginOf(add(onFirst(later)));

                return {
                  factory: (router) => {
                    router.plugin(plugin);
                  },
                };
              },
            ],
          ] satisfies typeof sources)
        : []),
    ]),
  ];

  for (const [name, source] of sources)
    it(`leaves the next request its page (${name})`, async () => {
      let left = 0;

      const served = serveRoutes(source, (router) => {
        left += 1;
        toUser(router);
      });

      assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
      assert.deepEqual(await during(served, '/app/slow'), SHELL);
      assert.equal(left, 1);
    });

  for (const [hook, second] of [
    ['onExit', '/app/open'],
    ['onRetain', '/app/area/two'],
  ] as const)
    it(`runs no ${hook} for a request after it`, async () => {
      let ran = 0;

      const served = serveRoutes(
        (later) => ({ page: { onEnter: fromPage(later) } }),
        ({ stateService }) => ignored(stateService.go('area.one')),
        [
          {
            name: 'area',
            url: '/area',
            [hook]: (transition: Transition) => {
              ran += 1;
              toUser(transition.router);
            },
          },
          { name: 'area.one', url: '/one' },
          { name: 'area.two', url: '/two' },
        ],
      );

      assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
      served.late.open();
      await settled();
      assert.deepEqual(await served.router.resolve(second), SHELL);
      assert.deepEqual(await during(served, '/app/slow'), SHELL);
      assert.equal(ran, 0);
    });
});
