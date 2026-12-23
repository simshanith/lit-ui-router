import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';

import { UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { createServerRouter } from '../src/index.ts';
import type {
  MountConfig,
  RouteDeclaration,
  ServerRouter,
} from '../src/index.ts';
import { installServerLocation } from '../src/location.ts';
import type { ServerLocationRouter } from '../src/location.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-runtime.ts';
import { applyUrlConfig } from '../src/url-config.ts';
import type { RouterUrlConfig } from '../src/url-config.ts';
import { stubDev } from './import-meta-env.ts';
import { createRuntimeRouter } from './router-kind.ts';

const routes: RouteDeclaration[] = [
  { name: 'contacts', url: '/contacts/:id' },
  { name: 'legacy', url: '/legacy', redirectTo: 'home' },
  { name: 'home', url: '/home' },
  { name: 'root', url: '' },
  { name: 'notFound' },
];

const served = (
  createRouter: () => UIRouter,
  mount: Partial<MountConfig> = {},
): ServerRouter =>
  createServerRouter({
    mounts: { '/app': { routes, strategy: 'simulate', ...mount } },
    simulate: () =>
      Promise.resolve({
        simulateStrategy: createSimulateStrategy(createRouter),
      }),
  });

// The two plugins every mount needs, and nothing else.
const leastRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin, { html5Mode: true });
  router.plugin(urlRulesPlugin);

  return router;
};

const warnings = (t: TestContext): string[] => {
  const messages: string[] = [];

  t.mock.method(console, 'warn', (message: string) => {
    messages.push(message);
  });

  return messages;
};

const SHELL = { kind: 'shell', mount: '/app' };

describe('createSimulateStrategy', () => {
  it('serves a mount with a location and url rules alone, from pooled routers', async () => {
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
    // One to check the factory as the strategy loads, one pooled.
    assert.equal(builds, 2);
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

  for (const dev of [true, false])
    it(`answers the shell when a mount's router fails to build, ${dev ? 'warning once' : 'silently in production'}`, async (t) => {
      const messages = warnings(t);
      t.after(stubDev(dev));

      const router = served(leastRouter, {
        config: { strict: false, trailingSlash: { pages: 'always' } },
      });

      assert.deepEqual(await router.resolve('/app/legacy'), SHELL);
      assert.deepEqual(await router.resolve('/app/home'), SHELL);
      assert.deepEqual(
        messages,
        dev
          ? [
              "ui-router-server: createSimulateStrategy: mount '/app' couldn't build its router, so its requests answer the shell: Error: applyUrlConfig: trailingSlash needs the state registry's decorator(); on a ui-router-runtime router install viewsPlugin from ui-router-runtime/views first",
            ]
          : [],
      );
    });
});

describe('a ui-router-runtime router without what the server helpers need', () => {
  it('names urlRulesPlugin, before changing the router', () => {
    const calls: [string, (router: ServerLocationRouter) => void][] = [
      ['applyUrlConfig', applyUrlConfig],
      ['installServerLocation', installServerLocation],
    ];

    for (const [name, call] of calls) {
      const router = new UIRouter();

      assert.throws(() => call(router), {
        message: `${name} needs the url service; on a ui-router-runtime router install urlRulesPlugin from ui-router-runtime/url-rules first`,
      });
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
