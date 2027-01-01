import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { servicesPlugin, UIRouter as CoreRouter } from '@uirouter/core';
import { UIRouter } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { withPlugins } from 'ui-router-runtime/installed';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';

import { installServerLocation as installOnCore } from '../src/location.ts';
import { installServerLocation } from '../src/location-runtime.ts';
import type { ServerLocationOptions } from '../src/location-runtime.ts';
import { urlPatternPlugin } from '../src/url-pattern-client.ts';
import {
  urlPatternCompiler,
  urlPatternMatcherCompiler,
} from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';

const coreRouter = (): CoreRouter => {
  const router = new CoreRouter();
  router.plugin(servicesPlugin);

  return router;
};

const fullRouter = () =>
  withPlugins(new UIRouter(), viewsPlugin, customUrlMatchersPlugin);

const slashed = {
  strict: false,
  trailingSlash: { pages: 'always' },
} as const;

interface Hrefs {
  href(
    name: string,
    params?: Record<string, string>,
    options?: { absolute?: boolean },
  ): string | null;
}

// What an app reads off a router the call returned, on either router.
const readings = (router: {
  readonly stateService: Hrefs;
  readonly locationConfig: { html5Mode(): boolean; baseHref(): string };
  readonly urlService: {
    url(): string;
    path(): string;
    hash(): string;
    search(): object;
    match(url: {
      path: string;
    }): { rule: { type: string }; match: unknown } | null | undefined;
  };
}) => {
  const { stateService, locationConfig, urlService } = router;

  const matched = (path: string) => {
    const result = urlService.match({ path });

    // SAFETY: a state rule's match is its param values, on either router.
    return result && [result.rule.type, { ...(result.match as object) }];
  };

  return {
    hrefs: [false, true].flatMap((absolute) => [
      stateService.href('sheet', { num: '7B' }, { absolute }),
      stateService.href('sheet', { num: '1A' }, { absolute }),
      stateService.href('badge', {}, { absolute }),
      stateService.href('release', { pkg: 'a b' }, { absolute }),
    ]),
    matches: ['/sheet/7B', '/sheet/7B/', '/SHEET/7B', '/releases/a/'].map(
      matched,
    ),
    html5Mode: locationConfig.html5Mode(),
    baseHref: locationConfig.baseHref(),
    url: [
      urlService.url(),
      urlService.path(),
      urlService.hash(),
      { ...urlService.search() },
    ],
  };
};

const states = (withPattern: boolean) => [
  { name: 'sheet', url: '/sheet/:num', params: { num: '1A' } },
  { name: 'badge', url: '/badge.svg', response: true as const },
  {
    name: 'release',
    url: withPattern ? urlPattern('/releases/:pkg') : '/releases/:pkg',
  },
];

describe('installServerLocation on ui-router-runtime, beside core', () => {
  const axes = {
    html5Mode: [undefined, true, false],
    baseHref: [undefined, '', '/', '/app/', '/app', '/app/index.html'],
    url: [undefined, '/', '/sheet/7B?tab=a&tab=b#top'],
    urlConfig: [
      undefined,
      { strict: false, caseInsensitive: true, defaultSquashPolicy: '~' },
      slashed,
      {
        strict: false,
        trailingSlash: { pages: 'never', responses: 'always' },
      },
    ],
    urlPattern: [undefined, urlPatternCompiler],
  } as const;

  for (const html5Mode of axes.html5Mode)
    for (const baseHref of axes.baseHref)
      it(`reads the same with html5Mode ${html5Mode}, baseHref ${baseHref}`, () => {
        for (const url of axes.url)
          for (const urlConfig of axes.urlConfig)
            for (const pattern of axes.urlPattern) {
              const options = {
                html5Mode,
                baseHref,
                url,
                urlConfig,
                urlPattern: pattern,
              };

              const core = installOnCore(coreRouter(), options);
              const runtime = installServerLocation(fullRouter(), options);

              for (const state of states(pattern !== undefined)) {
                core.stateRegistry.register({ ...state });
                runtime.stateRegistry.register({ ...state });
              }

              assert.deepEqual(
                readings(runtime),
                readings(core),
                JSON.stringify(options),
              );
            }
      });

  it('drops a baseHref after its last slash from hrefs, on both', () => {
    for (const [baseHref, href] of [
      ['/app/', '/app/sheet/7B'],
      ['/app', '/sheet/7B'],
    ]) {
      const core = installOnCore(coreRouter(), { baseHref });
      const runtime = installServerLocation(new UIRouter(), { baseHref });
      const sheet = { name: 'sheet', url: '/sheet/:num' };
      core.stateRegistry.register({ ...sheet });
      runtime.stateRegistry.register({ ...sheet });

      assert.equal(core.stateService.href('sheet', { num: '7B' }), href);
      assert.equal(runtime.stateService.href('sheet', { num: '7B' }), href);
    }
  });
});

describe('installServerLocation on a plain ui-router-runtime router', () => {
  it('returns the same router and routes the requested url', async () => {
    const bare = new UIRouter();

    const router = installServerLocation(bare, {
      url: '/sheet/7B',
      baseHref: '/app/',
      urlConfig: { strict: false },
    });

    assert.equal(router, bare);
    router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });

    const settled = new Promise<void>((resolve) => {
      router.transitionService.onSuccess({}, () => resolve());
    });

    router.urlService.sync();
    await settled;

    assert.equal(router.globals.current.name, 'sheet');
    assert.equal(router.globals.params.num, '7B');
    assert.equal(router.urlService.url(), '/sheet/7B');
  });

  it('compiles the states registered before it', () => {
    const router = new UIRouter();
    router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });
    installServerLocation(router, { url: '/sheet/7B' });

    assert.equal(router.stateService.href('sheet', { num: '7B' }), '/sheet/7B');
  });

  it('keeps url rules already installed, their rules and config included', () => {
    const router = withPlugins(new UIRouter(), urlRulesPlugin);
    const { rules } = router.urlService;
    const plugin = router.getPlugin('runtime.urlRules');
    router.urlService.config.caseInsensitive(true);
    rules.otherwise('/home');
    const installed = installServerLocation(router, { url: '/gone' });
    installed.stateRegistry.register({ name: 'home', url: '/home' });

    assert.equal(installed.urlService.rules, rules);
    assert.equal(router.getPlugin('runtime.urlRules'), plugin);
    assert.equal(installed.urlService.config.caseInsensitive(), true);
    assert.equal(
      rules.rules().filter(({ type }) => type === 'STATE').length,
      1,
    );
    assert.equal(
      installed.urlService.match({ path: '/HOME' })?.rule.type,
      'STATE',
    );
    installed.dispose();
  });

  it('installs the url rules and the location alone', () => {
    const router = installServerLocation(new UIRouter(), { url: '/' });

    assert.deepEqual(
      router.getPlugin().map(({ name }) => name),
      ['runtime.urlRules', 'vanilla.memoryLocation'],
    );
    assert.equal(router.stateRegistry.decorator, undefined);
  });

  it('formats urlPattern() urls through the plugin alone', () => {
    const router = installServerLocation(fullRouter(), {
      urlConfig: slashed,
      urlPattern: { plugin: urlPatternPlugin },
    });

    router.stateRegistry.register({
      name: 'release',
      url: urlPattern('/releases/:pkg'),
    });

    assert.equal(
      router.stateService.href('release', { pkg: 'a' }),
      '/releases/a/',
    );
  });
});

describe('installServerLocation errors on ui-router-runtime', () => {
  const withState = () => {
    const router = new UIRouter();
    router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });

    return router;
  };

  const withRule = () => {
    const router = withPlugins(new UIRouter(), urlRulesPlugin);
    router.urlService.rules.when('/old', '/new');

    return router;
  };

  const matcherOnly =
    // SAFETY: what a JS caller can pass; the type rules this call out.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the two compilers' types differ by the member this lacks
    urlPatternMatcherCompiler as unknown as typeof urlPatternCompiler;

  const cases: [
    name: string,
    create: () => UIRouter,
    options: ServerLocationOptions,
    message: RegExp,
  ][] = [
    [
      'a url config after a state with a url',
      withState,
      { urlConfig: { strict: false } },
      /^applyUrlConfig: state 'sheet' is already registered/,
    ],
    [
      'a url config after a when() rule',
      withRule,
      { urlConfig: { strict: false } },
      /^applyUrlConfig: a url rule is already registered/,
    ],
    [
      'a trailing-slash policy without viewsPlugin',
      () => new UIRouter(),
      { urlConfig: slashed },
      /trailingSlash needs .* install viewsPlugin from ui-router-runtime\/views first$/,
    ],
    [
      'urlPattern without customUrlMatchersPlugin',
      () => withPlugins(new UIRouter(), viewsPlugin),
      { urlPattern: urlPatternCompiler },
      /^installServerLocation: urlPattern needs customUrlMatchersPlugin; install it from ui-router-runtime\/custom-url-matchers first$/,
    ],
    [
      'urlPattern without viewsPlugin',
      () => withPlugins(new UIRouter(), customUrlMatchersPlugin),
      { urlPattern: urlPatternCompiler },
      /^urlPatternPlugin needs .* install viewsPlugin from ui-router-runtime\/views first$/,
    ],
    [
      'a compiler that carries no plugin',
      fullRouter,
      { urlPattern: matcherOnly },
      /^installServerLocation: urlPattern needs urlPatternCompiler;/,
    ],
  ];

  for (const [name, create, options, message] of cases)
    it(`throws for ${name}, and leaves the router unchanged`, () => {
      const router = create();
      const { urlService } = router;
      const plugins = router.getPlugin();

      assert.throws(
        () => installServerLocation(router, { ...options, url: '/x' }),
        { message },
      );
      assert.deepEqual(router.getPlugin(), plugins);
      assert.equal(router.urlService, urlService);
      assert.equal(router.locationService, undefined);
      assert.notEqual(urlService?.config.strictMode(), false);
    });

  it('throws as core does for a policy on a strict router', () => {
    const urlConfig = { trailingSlash: { pages: 'always' } } as const;
    const message = /trailingSlash needs strict: false/;

    assert.throws(() => installOnCore(coreRouter(), { urlConfig }), message);
    assert.throws(
      () => installServerLocation(fullRouter(), { urlConfig }),
      message,
    );
  });
});
