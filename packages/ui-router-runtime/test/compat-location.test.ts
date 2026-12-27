import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import {
  BrowserLocationConfig as CoreBrowserLocationConfig,
  memoryLocationPlugin as coreMemoryLocationPlugin,
  pushStateLocationPlugin as corePushStateLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';

import {
  BrowserLocationConfig,
  hashLocationPlugin,
  lazyLoadPlugin,
  memoryLocationPlugin,
  navigationLocationPlugin,
  pushStateLocationPlugin,
  UIRouter,
  urlRulesPlugin,
} from '../src/compat.ts';
import { lazyLoadPlugin as rootLazyLoadPlugin } from '../src/lazy-load.ts';
import { urlRulesPlugin as rootUrlRulesPlugin } from '../src/url-rules.ts';
import { createFakeBrowser, withBrowserGlobals } from './fake-browser.ts';
import { createWindow } from './happy-window.ts';

// Core builds url rules into every router; compat's memoryLocationPlugin installs them, so core's recipe works unchanged.

const trace = async (router: UIRouter): Promise<unknown[]> => {
  router.stateRegistry.register({ name: 'user', url: '/user/:id?q' });

  const lines: unknown[] = [
    router.stateService.href('user', { id: '5', q: 'x' }),
  ];

  await router.stateService.go('user', { id: '5', q: 'x' });
  lines.push(
    router.urlService!.url(),
    { ...router.globals.params },
    router.stateService.is('user', { id: '9' }),
    router.stateService.is('user', { id: '5' }),
  );

  return lines;
};

const coreTrace = () => {
  const router = new CoreRouter();
  router.plugin(servicesPlugin);
  router.plugin(coreMemoryLocationPlugin);

  // SAFETY: core's router has every member the trace reads.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router and the runtime's share no declared type
  return trace(router as unknown as UIRouter);
};

describe('./compat memoryLocationPlugin', () => {
  it("follows core's recipe: urls compile, hrefs format and url params resolve", async () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);

    const runtime = await trace(router);

    assert.deepEqual(runtime, [
      '#/user/5?q=x',
      '/user/5?q=x',
      { '#': null, id: '5', q: 'x' },
      false,
      true,
    ]);
    assert.deepEqual(runtime, await coreTrace());
    router.dispose();
  });

  it('keeps the first url rules when urlRulesPlugin installs again, from either entry', () => {
    for (const second of [urlRulesPlugin, rootUrlRulesPlugin]) {
      const router = new UIRouter();
      router.plugin(memoryLocationPlugin);
      const { rules } = router.urlService!;
      const installed = router.getPlugin('runtime.urlRules');

      assert.equal(router.plugin(second), installed);
      assert.equal(router.urlService!.rules, rules);
      router.dispose();
    }

    const router = new UIRouter();
    const installed = router.plugin(urlRulesPlugin);
    router.plugin(memoryLocationPlugin);
    assert.equal(router.getPlugin('runtime.urlRules'), installed);
    assert.equal(router.urlService!.rules, installed.rules);
    router.dispose();
  });
});

describe('./compat pushStateLocationPlugin', () => {
  it('installs url rules too, so state urls compile and hrefs format', () => {
    const fake = createFakeBrowser('https://example.test/');
    const router = new UIRouter();
    router.plugin(pushStateLocationPlugin, { window: fake.window });
    router.stateRegistry.register({ name: 'user', url: '/user/:id?q' });

    assert.ok(router.getPlugin('runtime.urlRules'));
    assert.equal(
      router.stateService.href('user', { id: '5', q: 'x' }),
      '/user/5?q=x',
    );
    router.dispose();
  });
});

// Core builds future states and lazyLoad into every router; each compat location installs them.

const windows: ReturnType<typeof createWindow>[] = [];

after(() => Promise.all(windows.map((window) => window.happyDOM.close())));

// The fake browser takes no write to `location.hash`; happy-dom does.
const openWindow = () => {
  const window = createWindow('https://example.test/');
  windows.push(window);

  return window;
};

const LOCATIONS: readonly (readonly [
  label: string,
  install: (router: UIRouter) => void,
])[] = [
  ['memory', (router) => router.plugin(memoryLocationPlugin)],
  [
    'hash',
    (router) =>
      router.plugin(hashLocationPlugin, {
        window: openWindow(),
      }),
  ],
  [
    'push-state',
    (router) =>
      router.plugin(pushStateLocationPlugin, {
        window: createFakeBrowser('https://example.test/').window,
      }),
  ],
  [
    'navigation (its fallback)',
    (router) =>
      router.plugin(navigationLocationPlugin, {
        fallback: (owner) =>
          pushStateLocationPlugin(owner, {
            window: createFakeBrowser('https://example.test/').window,
          }),
      }),
  ],
];

const lazyTrace = async (router: UIRouter): Promise<unknown[]> => {
  const { stateRegistry, stateService } = router;
  const lines: unknown[] = [];

  const names = () => stateRegistry.get().map(({ name }) => name);

  stateRegistry.register({
    name: 'a.**',
    url: '/a',
    lazyLoad: () => {
      lines.push('load a');

      return Promise.resolve({
        states: [
          { name: 'a', url: '/a' },
          { name: 'a.b', url: '/b' },
        ],
      });
    },
  });
  stateRegistry.register({
    name: 'plain',
    url: '/plain',
    lazyLoad: () => {
      lines.push('load plain');

      return Promise.resolve({});
    },
  });
  lines.push(names());

  for (const name of ['a.b', 'plain', 'a.b', 'plain']) {
    await stateService.go(name);
    lines.push(router.globals.current.name, router.urlService!.url());
  }

  lines.push(names());

  return lines;
};

const coreLazyTrace = () => {
  const router = new CoreRouter();
  router.plugin(servicesPlugin);
  router.plugin(coreMemoryLocationPlugin);

  // SAFETY: core's router has every member the trace reads.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router and the runtime's share no declared type
  return lazyTrace(router as unknown as UIRouter);
};

describe('compat location plugins install lazyLoadPlugin', () => {
  for (const [label, install] of LOCATIONS) {
    it(`lazy loads as core does with no install of its own: ${label}`, async () => {
      const router = new UIRouter();
      install(router);
      const expected = await coreLazyTrace();

      assert.equal(expected.filter((line) => line === 'load a').length, 1);
      assert.deepEqual(await lazyTrace(router), expected);
      router.dispose();
    });

    it(`keeps the first install when the app installs it too: ${label}`, async () => {
      const expected = await coreLazyTrace();

      for (const second of [lazyLoadPlugin, rootLazyLoadPlugin]) {
        const early = new UIRouter();
        install(early);
        const installed = early.getPlugin('runtime.lazyLoad');
        const hooks = early.transitionService.getHooks('onBefore').length;

        assert.ok(installed);
        assert.equal(early.plugin(second), installed);
        assert.equal(
          early.transitionService.getHooks('onBefore').length,
          hooks,
        );
        assert.deepEqual(await lazyTrace(early), expected);

        const late = new UIRouter();
        const own = late.plugin(second);
        install(late);
        assert.equal(late.getPlugin('runtime.lazyLoad'), own);
        assert.deepEqual(await lazyTrace(late), expected);

        for (const router of [early, late]) {
          router.dispose();
          assert.equal('lazyLoad' in router.stateService, false);
          assert.equal(
            router.transitionService.getHooks('onBefore').length,
            hooks - 1,
          );
        }
      }
    });
  }

  it('installs neither url rules nor lazy load without a location', () => {
    const router = new UIRouter();

    assert.deepEqual(router.getPlugin(), []);
    assert.throws(() => router.stateRegistry.register({ name: 'a.**' }), {
      message: /install lazyLoadPlugin/,
    });
    router.dispose();
  });
});

type Router = CoreRouter | UIRouter;

// Each listener records what it is called with; `disposer` disposes the router on its first url change.
const listen = (router: Router, log: string[], disposer = false) => {
  // SAFETY: both routers install a url service with these members.
  const urlService = router.urlService as {
    onChange(callback: (event?: { url?: string }) => void): () => void;
    url(newUrl?: string): string;
  };

  let disposed = false;

  urlService.onChange((event) => {
    log.push(`first ${event?.url ?? 'no event'}`);

    if (disposer && event && !disposed) {
      disposed = true;
      router.dispose();
    }
  });

  urlService.onChange((event) =>
    log.push(`second ${event?.url ?? 'no event'}`),
  );
  const off = urlService.onChange(() => log.push('removed'));
  off();

  return urlService;
};

describe('compat BrowserLocationConfig', () => {
  it("takes core's constructor: the router, unread, then html5 mode defaulting to false", () => {
    const fake = createFakeBrowser('https://example.test/app/page');

    withBrowserGlobals(fake, () => {
      const router = new UIRouter();

      for (const [config, core] of [
        [new BrowserLocationConfig(router), new CoreBrowserLocationConfig()],
        [
          new BrowserLocationConfig(router, true),
          new CoreBrowserLocationConfig(undefined, true),
        ],
      ] as const) {
        assert.equal(config.html5Mode(), core.html5Mode());
        assert.equal(config.baseHref(), core.baseHref());
        assert.equal(
          config.baseHref('http://x.test/b/'),
          core.baseHref('http://x.test/b/'),
        );
        assert.equal(config.host(), core.host());
      }

      assert.equal(new BrowserLocationConfig(router).html5Mode(), false);
    });
  });
});

describe("differential: compat location dispose vs @uirouter/core's", () => {
  const cases = [
    {
      label: 'memory location',
      core: (router: CoreRouter) => router.plugin(coreMemoryLocationPlugin),
      compat: (router: UIRouter) => router.plugin(memoryLocationPlugin),
    },
    {
      label: 'push-state location',
      core: (router: CoreRouter) => router.plugin(corePushStateLocationPlugin),
      compat: (router: UIRouter) => router.plugin(pushStateLocationPlugin),
    },
  ];

  const run = <R extends Router>(
    create: () => R,
    install: (router: R) => void,
    disposer: boolean,
  ): string[] => {
    const fake = createFakeBrowser('https://example.test/');

    return withBrowserGlobals(fake, () => {
      const router = create();
      install(router);
      const log: string[] = [];
      const urlService = listen(router, log, disposer);

      if (disposer) urlService.url('/b');
      else router.dispose();

      // Past dispose, nothing is listening.
      urlService.url('/c');

      return log;
    });
  };

  const coreRouter = () => {
    const router = new CoreRouter();
    router.plugin(servicesPlugin);

    return router;
  };

  for (const { label, core, compat } of cases) {
    it(`calls each listener once with no event on dispose, as core does: ${label}`, () => {
      const expected = run(coreRouter, core, false);

      assert.deepEqual(expected, ['first no event', 'second no event']);
      assert.deepEqual(
        run(() => new UIRouter(), compat, false),
        expected,
      );
    });

    it(`notifies no later listener of the change once a listener disposes, as core: ${label}`, () => {
      const expected = run(coreRouter, core, true);

      assert.deepEqual(
        run(() => new UIRouter(), compat, true),
        expected,
      );
    });
  }
});
