import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter,
  type UIRouterPlugin,
} from '@uirouter/core';

import {
  installServerLocation,
  serverLocationPlugin,
} from '../src/location.ts';
import { applyUrlConfig } from '../src/url-config.ts';
import type { RouterUrlConfig } from '../src/url-config.ts';
import type { UrlMatcherCompilerConfig } from '../src/url-matcher.ts';
import { urlPatternPlugin } from '../src/url-pattern-client.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';

// A bare core router: services, whatever location the case is about, and one
// parameterised state to build hrefs from.
const sheetRouter = (
  plugin?: (uiRouter: UIRouter) => UIRouterPlugin,
): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);

  if (plugin) router.plugin(plugin);
  router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });

  return router;
};

// Pages spell a trailing slash; both spellings match first.
const slashed: RouterUrlConfig = {
  strict: false,
  trailingSlash: { pages: 'always' },
};

// A router with services and nothing else, for the cases that order the rest.
const bareRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);

  return router;
};

// Resolves on the first successful transition.
const onceSettled = (router: UIRouter): Promise<void> =>
  new Promise((resolve) =>
    router.transitionService.onSuccess({}, () => {
      resolve();
    }),
  );

describe('serverLocationPlugin', () => {
  it('builds path hrefs where the shipped memory plugin builds hash ones', () => {
    assert.equal(
      sheetRouter(serverLocationPlugin).stateService.href('sheet', {
        num: '7B',
      }),
      '/sheet/7B',
    );
    assert.equal(
      sheetRouter(memoryLocationPlugin).stateService.href('sheet', {
        num: '7B',
      }),
      '#/sheet/7B',
    );
  });

  it('builds hash hrefs under `{ html5Mode: false }`', () => {
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(serverLocationPlugin, { html5Mode: false });
    router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });

    assert.equal(
      router.stateService.href('sheet', { num: '7B' }),
      '#/sheet/7B',
    );
    assert.equal(router.locationConfig.html5Mode(), false);
  });
});

describe('installServerLocation', () => {
  it('returns the same router, on the path-shaped plugin, at the requested url', () => {
    const router = sheetRouter();

    const installed = installServerLocation(router, { url: '/sheet/7B' });

    assert.equal(installed, router);
    assert.equal(router.urlService.path(), '/sheet/7B');
    assert.equal(router.locationConfig.html5Mode(), true);
  });

  it('builds hash hrefs, and reports hash mode, under `{ html5Mode: false }`', () => {
    const router = installServerLocation(sheetRouter(), {
      html5Mode: false,
      url: '/sheet/7B',
    });

    assert.equal(
      router.stateService.href('sheet', { num: '7B' }),
      '#/sheet/7B',
    );
    assert.equal(router.locationConfig.html5Mode(), false);
    assert.equal(router.urlService.path(), '/sheet/7B');
  });

  it('routes the requested url once the router starts', async () => {
    const router = installServerLocation(sheetRouter(), { url: '/sheet/7B' });

    const settled = onceSettled(router);

    // Plain core has no start(); syncing the url is what a router start does.
    router.urlService.sync();
    await settled;

    assert.equal(router.globals.current.name, 'sheet');
    assert.equal(router.globals.params.num, '7B');
  });

  it('prefixes hrefs with the mount, and matches urls without it', async () => {
    const router = installServerLocation(sheetRouter(), {
      url: '/sheet/7B',
      baseHref: '/app/',
    });

    const settled = onceSettled(router);

    // Plain core has no start(); syncing the url is what a router start does.
    router.urlService.sync();
    await settled;

    assert.equal(router.globals.current.name, 'sheet');
    assert.equal(
      router.stateService.href('sheet', { num: '7B' }),
      '/app/sheet/7B',
    );
  });

  it('leaves the url alone when none was requested', () => {
    const router = installServerLocation(sheetRouter());

    assert.equal(router.urlService.path(), '');
  });

  describe('urlConfig', () => {
    const matches = (router: UIRouter, path: string): boolean =>
      router.urlService.match({ path }) !== null;

    it('compiles into states registered afterwards', () => {
      const router = installServerLocation(bareRouter(), {
        url: '/sheet/7B/',
        urlConfig: {
          strict: false,
          caseInsensitive: true,
          defaultSquashPolicy: '~',
        },
      });

      router.stateRegistry.register({
        name: 'sheet',
        url: '/sheet/:num',
        params: { num: '1A' },
      });

      assert.equal(matches(router, '/sheet/7B/'), true);
      assert.equal(matches(router, '/SHEET/7B'), true);
      assert.equal(
        router.stateService.href('sheet', { num: '1A' }),
        '/sheet/~',
      );
      assert.equal(router.urlService.path(), '/sheet/7B/');
    });

    it("takes a mount's config as is", () => {
      const config: UrlMatcherCompilerConfig = {
        strict: false,
        decodeParams: true,
      };

      const router = installServerLocation(bareRouter(), { urlConfig: config });

      router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });

      assert.equal(matches(router, '/sheet/7B/'), true);
    });

    it('throws before changing a router that already has a url state', () => {
      const router = sheetRouter();

      assert.throws(
        () =>
          installServerLocation(router, {
            url: '/sheet/7B/',
            baseHref: '/app/',
            urlConfig: { strict: false },
          }),
        {
          message:
            "applyUrlConfig: state 'sheet' is already registered, and core compiled its url under the previous config. Apply the url config before registering states or url rules.",
        },
      );
      assert.equal(router.getPlugin('server.memoryLocation'), undefined);
      assert.equal(router.urlService.config.strictMode(), true);
      router.stateRegistry.register({ name: 'later', url: '/later' });
      assert.equal(matches(router, '/later/'), false);
    });

    it('is not checked when left out', () => {
      const router = installServerLocation(sheetRouter(), { url: '/sheet/7B' });

      assert.equal(router.urlService.path(), '/sheet/7B');
    });
  });

  describe('urlPattern', () => {
    // A page state on each kind of url, so the policy's reach shows side by side.
    const registerReleases = (router: UIRouter): void => {
      router.stateRegistry.register({
        name: 'release',
        url: urlPattern('/releases/:pkg'),
      });
      router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });
    };

    const hrefs = (router: UIRouter): (string | null)[] => [
      router.stateService.href('release', { pkg: 'a' }),
      router.stateService.href('sheet', { num: '7B' }),
    ];

    it("applies the compiler's plugin before the url config, so the trailing-slash policy formats urlPattern() urls", () => {
      const router = installServerLocation(bareRouter(), {
        url: '/releases/a/',
        urlConfig: slashed,
        urlPattern: urlPatternCompiler,
      });

      registerReleases(router);

      assert.deepEqual(hrefs(router), ['/releases/a/', '/sheet/7B/']);
      assert.equal(router.getPlugin('urlPattern')?.name, 'urlPattern');
      assert.equal(
        router.urlService.match({ path: '/releases/a' })?.rule.type,
        'STATE',
      );
    });

    it('takes the plugin alone, as createHeadlessRouter does', () => {
      const router = installServerLocation(bareRouter(), {
        urlConfig: slashed,
        urlPattern: { plugin: urlPatternPlugin },
      });

      registerReleases(router);

      assert.deepEqual(hrefs(router), ['/releases/a/', '/sheet/7B/']);
    });

    it('keeps a plugin already applied first', () => {
      const router = bareRouter();
      const plugin = router.plugin(urlPatternPlugin);
      installServerLocation(router, {
        urlConfig: slashed,
        urlPattern: urlPatternCompiler,
      });
      registerReleases(router);

      assert.equal(router.getPlugin('urlPattern'), plugin);
      assert.deepEqual(hrefs(router), ['/releases/a/', '/sheet/7B/']);
    });

    it('throws before applying the plugin to a router that already has a url state', () => {
      const router = sheetRouter();

      assert.throws(
        () =>
          installServerLocation(router, {
            urlConfig: slashed,
            urlPattern: urlPatternCompiler,
          }),
        /applyUrlConfig: state 'sheet' is already registered/,
      );
      assert.equal(router.getPlugin('urlPattern'), undefined);
      assert.equal(router.getPlugin('server.memoryLocation'), undefined);
    });
  });
});

describe('urlPatternPlugin applied after a trailing-slash policy', () => {
  const lateOrders = {
    'installServerLocation({ urlConfig })': (router) => {
      installServerLocation(router, { urlConfig: slashed });
    },
    applyUrlConfig: (router) => {
      installServerLocation(router);
      applyUrlConfig(router, slashed);
    },
  } satisfies Record<string, (router: UIRouter) => void>;

  for (const [name, configure] of Object.entries(lateOrders))
    it(`throws when a url the policy respells builds, after ${name}`, () => {
      const router = bareRouter();
      configure(router);
      router.plugin(urlPatternPlugin);

      assert.throws(
        () =>
          router.stateRegistry.register({
            name: 'release',
            url: urlPattern('/releases/:pkg'),
          }),
        {
          message:
            "State 'release': urlPatternPlugin was applied after applyUrlConfig's trailingSlash policy, which then can't respell this url; apply the plugin first, or pass it to installServerLocation as urlPattern beside urlConfig",
        },
      );
    });

  const lateRouter = (pages: 'always' | 'never'): UIRouter => {
    const router = bareRouter();
    installServerLocation(router, {
      urlConfig: { strict: false, trailingSlash: { pages } },
    });
    router.plugin(urlPatternPlugin);

    return router;
  };

  for (const [pages, pathname, href] of [
    ['never', '/releases/:pkg', '/releases/a'],
    ['always', '/releases/:pkg/', '/releases/a/'],
  ] as const)
    it(`builds '${pathname}', which already spells pages: '${pages}'`, () => {
      const router = lateRouter(pages);
      router.stateRegistry.register({
        name: 'release',
        url: urlPattern(pathname),
      });

      assert.equal(router.stateService.href('release', { pkg: 'a' }), href);
    });

  it("throws for '/releases/:pkg/' under pages: 'never'", () => {
    const router = lateRouter('never');

    assert.throws(
      () =>
        router.stateRegistry.register({
          name: 'release',
          url: urlPattern('/releases/:pkg/'),
        }),
      /State 'release': urlPatternPlugin was applied after/,
    );
  });

  it('builds a url ending in a raw group, whose value may end in a slash', () => {
    const router = lateRouter('always');
    router.stateRegistry.register({
      name: 'release',
      url: urlPattern('/releases/:pkg'),
      params: { pkg: { type: 'string', raw: true } },
    });

    assert.equal(
      router.stateService.href('release', { pkg: 'a/' }),
      '/releases/a/',
    );
  });

  it('builds the urls the policy leaves as requested', () => {
    const router = bareRouter();
    installServerLocation(router, { urlConfig: slashed });
    router.plugin(urlPatternPlugin);

    router.stateRegistry.register({
      name: 'latest',
      url: urlPattern('/releases/:pkg/latest'),
      response: true,
    });

    assert.equal(
      router.stateService.href('latest', { pkg: 'a' }),
      '/releases/a/latest',
    );
  });

  it('builds every url under a policy that respells nothing', () => {
    const router = bareRouter();
    installServerLocation(router, {
      urlConfig: { strict: false, trailingSlash: {} },
    });
    router.plugin(urlPatternPlugin);
    router.stateRegistry.register({
      name: 'release',
      url: urlPattern('/releases/:pkg'),
    });

    assert.equal(
      router.stateService.href('release', { pkg: 'a' }),
      '/releases/a',
    );
  });

  it('builds every url when the url config set no policy', () => {
    const router = bareRouter();
    installServerLocation(router, { urlConfig: { strict: false } });
    router.plugin(urlPatternPlugin);
    router.stateRegistry.register({
      name: 'release',
      url: urlPattern('/releases/:pkg'),
    });

    assert.equal(
      router.urlService.match({ path: '/releases/a/' })?.rule.type,
      'STATE',
    );
  });
});
