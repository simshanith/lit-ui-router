import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';

import { createFetchHandler } from '../src/fetch.ts';
import { createServerRouter } from '../src/index.ts';
import type {
  MountConfig,
  RouteDeclaration,
  ServerRouter,
  SimulateLoader,
} from '../src/index.ts';
import { installServerLocation } from '../src/location.ts';
import type { ServerLocationRouter } from '../src/location.ts';
import { installServerLocation as installOnRuntime } from '../src/location-runtime.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import { applyUrlConfig } from '../src/url-config.ts';
import type { RouterUrlConfig } from '../src/url-config.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';
import { stubDev } from './import-meta-env.ts';
import { createRuntimeRouter } from './router-kind.ts';

const routes: RouteDeclaration[] = [
  { name: 'contacts', url: '/contacts/:id' },
  { name: 'legacy', url: '/legacy', redirectTo: 'home' },
  { name: 'home', url: '/home' },
  { name: 'root', url: '' },
  { name: 'notFound' },
];

const loader =
  (createRouter: () => UIRouter): SimulateLoader =>
  () =>
    Promise.resolve({ simulateStrategy: createSimulateStrategy(createRouter) });

const served = (
  createRouter: () => UIRouter,
  mount: Partial<MountConfig> = {},
): ServerRouter =>
  createServerRouter({
    mounts: { '/app': { routes, strategy: 'simulate', ...mount } },
    simulate: loader(createRouter),
  });

// The two plugins every mount needs, and nothing else.
const leastRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin, { html5Mode: true });
  router.plugin(urlRulesPlugin);

  return router;
};

const SHELL = { kind: 'shell', mount: '/app' };

describe('createSimulateStrategy', () => {
  it('serves a mount on routers installServerLocation readies', async () => {
    const router = served(() => installOnRuntime(new UIRouter()));

    assert.deepEqual(await router.resolve('/app/contacts/1'), SHELL);
    assert.deepEqual(await router.resolve('/app/legacy'), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/home',
      status: 302,
    });
  });

  it('serves a mount with a location and url rules alone, from a router per request with setup', async () => {
    let builds = 0;

    const router = served(
      () => {
        builds += 1;

        return leastRouter();
      },
      {
        otherwise: { state: 'notFound' },
        setup({ transitionService, stateService }) {
          transitionService.onBefore({ to: 'contacts' }, (transition) =>
            transition.params().id === '1'
              ? stateService.target('home')
              : undefined,
          );
        },
      },
    );

    const redirect = {
      kind: 'redirect',
      mount: '/app',
      location: '/app/home',
      status: 302,
    };

    assert.deepEqual(await router.resolve('/app/contacts/2'), SHELL);
    assert.deepEqual(await router.resolve('/app/legacy'), redirect);
    assert.deepEqual(await router.resolve('/app/contacts/1'), redirect);
    assert.deepEqual(await router.resolve('/app/nope'), {
      kind: 'shell',
      mount: '/app',
      status: 404,
    });
    // One to check the factory as the strategy loads, then one per request.
    assert.equal(builds, 5);
  });

  it('rejects a router without url rules, or without a location, naming the plugin', async () => {
    const located = () => {
      const router = new UIRouter();
      router.plugin(memoryLocationPlugin);

      return router;
    };

    await assert.rejects(served(located).resolve('/app/home'), {
      name: 'TypeError',
      message:
        'createSimulateStrategy: the router has no url rules; on a ui-router-runtime router install urlRulesPlugin from ui-router-runtime/url-rules',
    });
    await assert.rejects(served(createRuntimeRouter).resolve('/app/home'), {
      name: 'TypeError',
      message:
        'createSimulateStrategy: the router has no location; on a ui-router-runtime router install memoryLocationPlugin from ui-router-runtime/location/memory',
    });
  });

  it("rejects every simulate mount with the factory's own error when its first call throws, and never retries", async () => {
    const failure = new Error('no router yet');
    let calls = 0;

    const router = createServerRouter({
      mounts: {
        '/app': { routes, strategy: 'simulate' },
        '/ok': { routes, strategy: 'simulate' },
        '/matcher': { routes },
      },
      simulate: loader(() => {
        calls += 1;

        if (calls === 1) throw failure;

        return leastRouter();
      }),
    });

    for (const path of ['/app/home', '/ok/home', '/app/home'])
      await assert.rejects(router.resolve(path), (error) => error === failure);

    assert.equal(calls, 1);
    assert.deepEqual(await router.resolve('/matcher/home'), {
      kind: 'shell',
      mount: '/matcher',
    });
  });

  const plugged =
    (...plugins: Parameters<UIRouter['plugin']>[0][]) =>
    (): UIRouter => {
      const router = leastRouter();

      for (const plugin of plugins) router.plugin(plugin);

      return router;
    };

  // App states, whose resolve and lazyLoad a RouteDeclaration leaves out.
  const resolving = { name: 'r', url: '/r', resolve: { x: () => 1 } };

  const lazy = {
    name: 'l',
    url: '/l',
    lazyLoad: () => Promise.resolve({ states: [] }),
  };

  const missing: {
    plugin: string;
    createRouter: () => UIRouter;
    mount: Partial<MountConfig>;
    reason: RegExp;
  }[] = [
    {
      plugin: 'resolvesPlugin for a resolve',
      createRouter: leastRouter,
      mount: {
        routes: [...routes, resolving],
      },
      reason: /State 'r' declares resolve, .* install resolvesPlugin/,
    },
    {
      plugin: 'lazyLoadPlugin for a lazyLoad',
      createRouter: leastRouter,
      mount: {
        routes: [...routes, lazy],
      },
      reason: /lazyLoadPlugin/,
    },
    {
      plugin: 'viewsPlugin for a trailingSlash policy',
      createRouter: leastRouter,
      mount: { config: { strict: false, trailingSlash: { pages: 'always' } } },
      reason: /applyUrlConfig: trailingSlash needs .* install viewsPlugin/,
    },
    {
      plugin: 'viewsPlugin for urlPattern',
      createRouter: leastRouter,
      mount: { urlPattern: urlPatternCompiler },
      reason: /viewsPlugin/,
    },
    {
      plugin: 'customUrlMatchersPlugin for a urlPattern() url',
      createRouter: plugged(viewsPlugin),
      mount: {
        routes: [...routes, { name: 'p', url: urlPattern('/p/:id') }],
        urlPattern: urlPatternCompiler,
      },
      reason: /customUrlMatchersPlugin/,
    },
  ];

  for (const dev of [true, false])
    for (const { plugin, createRouter, mount, reason } of missing)
      it(`rejects a mount's requests without ${plugin}${dev ? '' : ', in production too'}`, async (t) => {
        t.after(stubDev(dev));

        const router = createServerRouter({
          mounts: {
            '/app': { routes, strategy: 'simulate', ...mount },
            '/ok': { routes, strategy: 'simulate' },
          },
          simulate: loader(createRouter),
        });

        const failure = (error: Error) => {
          assert.match(
            error.message,
            /^createSimulateStrategy: mount '\/app' couldn't build its router: /,
          );
          assert.match(error.message, reason);
          assert.ok(error.cause instanceof Error);

          return true;
        };

        await assert.rejects(router.resolve('/app/legacy'), failure);
        await assert.rejects(router.resolve('/app/nope'), failure);
        // The other mount's router builds, so it serves.
        assert.deepEqual(await router.resolve('/ok/legacy'), {
          kind: 'redirect',
          mount: '/ok',
          location: '/ok/home',
          status: 302,
        });
      });

  it('rejects every path to a mount that cannot build: prewarmed, reading locals, or matching a marked state', async () => {
    const router = createServerRouter({
      mounts: {
        '/app': {
          routes: [
            { name: 'claims', url: '/claims', delegate: 'ledger' },
            { name: 'home', url: '/home' },
          ],
          strategy: 'simulate',
          prewarm: 2,
          setup() {
            throw new Error('boom');
          },
        },
      },
      simulate: loader(leastRouter),
    });

    const handler = createFetchHandler(router, {
      serveShell: () => new Response('shell'),
      delegates: { ledger: () => new Response(null, { status: 202 }) },
    });

    const failure = {
      message:
        "createSimulateStrategy: mount '/app' couldn't build its router: Error: boom",
    };

    await assert.rejects(router.resolve('/app/home'), failure);
    await assert.rejects(
      router.resolve('/app/home', { locals: () => ({}) }),
      failure,
    );
    await assert.rejects(
      handler(
        new Request('https://example.com/app/claims', { method: 'POST' }),
      ),
      failure,
    );
  });
});

describe('a ui-router-runtime router without what the server helpers need', () => {
  it('names what installs the url service, before changing the router', () => {
    const calls: [string, (router: ServerLocationRouter) => void][] = [
      [
        'applyUrlConfig needs the url service; on a ui-router-runtime router install urlRulesPlugin from ui-router-runtime/url-rules first',
        applyUrlConfig,
      ],
      [
        'installServerLocation needs the url service; for a ui-router-runtime router import installServerLocation from ui-router-server/location/runtime, which installs it',
        installServerLocation,
      ],
    ];

    for (const [message, call] of calls) {
      const router = new UIRouter();

      assert.throws(() => call(router), { message });
      assert.deepEqual(router.getPlugin(), []);
    }
  });

  it('names viewsPlugin for a trailingSlash policy, before changing the config', () => {
    const router = leastRouter();

    assert.throws(
      () =>
        applyUrlConfig(router, {
          strict: false,
          trailingSlash: { pages: 'always' },
        }),
      /applyUrlConfig: trailingSlash needs the state registry's decorator\(\); on a ui-router-runtime router install viewsPlugin/,
    );
    assert.equal(router.urlService?.config.strictMode(), true);
  });
});

describe("the runtime's own location beside installServerLocation", () => {
  it('gives the same hrefs, url and match, with core left out', () => {
    const urlConfig: RouterUrlConfig = {
      strict: false,
      trailingSlash: { pages: 'always' },
    };

    const installed = installServerLocation(createRuntimeRouter(), {
      url: '/sheet/7B?tab=notes',
      baseHref: '/app/',
      urlConfig,
    });

    const own = createRuntimeRouter();
    own.plugin(memoryLocationPlugin, { html5Mode: true, baseHref: '/app/' });
    applyUrlConfig(own, urlConfig);
    own.urlService?.url('/sheet/7B?tab=notes');

    const read = (router: UIRouter) => {
      router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num?tab' });

      return {
        href: router.stateService.href('sheet', { num: '7B' }),
        url: router.urlService?.url(),
        rule: router.urlService?.match({ path: '/sheet/7B' })?.rule.type,
      };
    };

    const expected = {
      href: '/app/sheet/7B/',
      url: '/sheet/7B?tab=notes',
      rule: 'STATE',
    };

    assert.deepEqual(read(installed), expected);
    assert.deepEqual(read(own), expected);
  });
});
