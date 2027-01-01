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

  const views =
    "\n  router.plugin(viewsPlugin); // from 'ui-router-runtime/views', for ";

  const matchers =
    "\n  router.plugin(customUrlMatchersPlugin); // from 'ui-router-runtime/custom-url-matchers', for urlPattern";

  const lacks = (...lines: string[]) =>
    `installServerLocation: the router lacks plugins these options need. Install them first:${lines.join('')}`;

  const bare = () => new UIRouter();
  const withViews = () => withPlugins(new UIRouter(), viewsPlugin);

  // SAFETY: the number a JS caller can pass, which the guard under test refuses.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- no number overlaps the type
  const badSquash = 5 as unknown as string;

  // SAFETY: what a JS caller can pass, which the guards under test refuse.
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a JS caller can pass any value
  const untyped = (options: unknown) => options as ServerLocationOptions;

  const cases: [
    name: string,
    create: () => UIRouter,
    options: ServerLocationOptions,
    message: string | RegExp,
  ][] = [
    [
      'a url config after a state with a url',
      withState,
      { urlConfig: { strict: false } },
      /^installServerLocation: state 'sheet' is already registered/,
    ],
    [
      'a url config after a when() rule',
      withRule,
      { urlConfig: { strict: false } },
      /^installServerLocation: a url rule is already registered/,
    ],
    [
      'trailingSlash on a bare router',
      bare,
      { urlConfig: slashed },
      lacks(`${views}trailingSlash`),
    ],
    [
      'urlPattern on a bare router',
      bare,
      { urlPattern: urlPatternCompiler },
      lacks(`${views}urlPattern`, matchers),
    ],
    [
      'both on a bare router',
      bare,
      { urlConfig: slashed, urlPattern: urlPatternCompiler },
      lacks(`${views}urlPattern and trailingSlash`, matchers),
    ],
    [
      'urlPattern with viewsPlugin alone',
      withViews,
      { urlPattern: urlPatternCompiler },
      lacks(matchers),
    ],
    [
      'urlPattern with customUrlMatchersPlugin alone',
      () => withPlugins(new UIRouter(), customUrlMatchersPlugin),
      { urlPattern: urlPatternCompiler },
      lacks(`${views}urlPattern`),
    ],
    [
      'a compiler that carries no plugin',
      fullRouter,
      { urlPattern: matcherOnly },
      /^installServerLocation: urlPattern needs urlPatternCompiler;/,
    ],
    ...[withViews, fullRouter].map((create): (typeof cases)[number] => [
      `a policy without strict: false on ${create.name}()`,
      create,
      {
        urlConfig: {
          caseInsensitive: true,
          trailingSlash: { pages: 'always' },
        },
      },
      'installServerLocation: trailingSlash needs strict: false, so both spellings match before the policy picks one',
    ]),
    [
      'an invalid defaultSquashPolicy',
      fullRouter,
      {
        urlConfig: {
          strict: false,
          caseInsensitive: true,
          defaultSquashPolicy: badSquash,
        },
        urlPattern: urlPatternCompiler,
      },
      'installServerLocation: defaultSquashPolicy takes a boolean or a string, not 5',
    ],
    ...[bare, fullRouter].flatMap((create): (typeof cases)[number][] => [
      [
        `a url that is a URL on ${create.name}()`,
        create,
        untyped({
          url: new URL('http://x.test/a'),
          urlConfig: { strict: false },
        }),
        'installServerLocation: url takes a string, such as pathname + search, not an object',
      ],
      [
        `a url that is a number on ${create.name}()`,
        create,
        untyped({ url: 5 }),
        'installServerLocation: url takes a string, such as pathname + search, not 5',
      ],
      ...Object.entries({
        false: false,
        '0': 0,
        NaN: Number.NaN,
        '0n': 0n,
      }).map(([name, url]): (typeof cases)[number] => [
        `a url that is ${name} on ${create.name}()`,
        create,
        untyped({ url }),
        `installServerLocation: url takes a string, such as pathname + search, not ${url}`,
      ]),
      [
        `a trailingSlash that is a string on ${create.name}()`,
        create,
        untyped({ urlConfig: { strict: false, trailingSlash: 'always' } }),
        "installServerLocation: trailingSlash takes an object, such as { pages: 'always' }, not always",
      ],
      [
        `a null trailingSlash on ${create.name}()`,
        create,
        untyped({ urlConfig: { strict: false, trailingSlash: null } }),
        "installServerLocation: trailingSlash takes an object, such as { pages: 'always' }, not null",
      ],
      [
        `a null-prototype defaultSquashPolicy on ${create.name}()`,
        create,
        untyped({ urlConfig: { defaultSquashPolicy: { __proto__: null } } }),
        'installServerLocation: defaultSquashPolicy takes a boolean or a string, not an object',
      ],
      [
        `a string urlPattern on ${create.name}()`,
        create,
        untyped({ urlPattern: 'x' }),
        'installServerLocation: urlPattern needs urlPatternCompiler; urlPatternMatcherCompiler carries no client plugin',
      ],
    ]),
  ];

  for (const [name, create, options, message] of cases)
    it(`throws for ${name}, and leaves the router unchanged`, () => {
      const router = create();
      const { urlService, urlMatcherFactory, locationConfig } = router;
      const plugins = router.getPlugin();

      assert.throws(
        () => installServerLocation(router, { url: '/x', ...options }),
        { message },
      );
      assert.deepEqual(router.getPlugin(), plugins);
      assert.equal(router.urlService, urlService);
      assert.equal(router.urlMatcherFactory, urlMatcherFactory);
      assert.equal(router.locationService, undefined);
      assert.equal(router.locationConfig, locationConfig);

      if (!urlMatcherFactory) return;
      assert.equal(urlMatcherFactory.strictMode(), true);
      assert.equal(urlMatcherFactory.caseInsensitive(), false);
      assert.equal(urlMatcherFactory.defaultSquashPolicy(), false);
    });

  for (const url of [null, undefined, ''])
    it(`takes a url that is ${JSON.stringify(url)} as none`, () => {
      const router = installServerLocation(withViews(), untyped({ url }));

      assert.equal(router.urlService.url(), '');
    });

  for (const trailingSlash of [false, 0, ''])
    it(`takes a trailingSlash that is ${JSON.stringify(trailingSlash)} as no policy`, () => {
      const router = installServerLocation(
        withViews(),
        untyped({ urlConfig: { strict: false, trailingSlash } }),
      );

      router.stateRegistry.register({ name: 's', url: '/s' });
      assert.equal(router.stateService.href('s'), '/s');
    });

  it('carries nothing of a refused config into a retry', () => {
    const router = withViews();

    assert.throws(() =>
      installServerLocation(router, {
        urlConfig: {
          caseInsensitive: true,
          trailingSlash: { pages: 'always' },
        },
      }),
    );

    const installed = installServerLocation(router, {
      urlConfig: { strict: false },
    });

    installed.stateRegistry.register({ name: 's', url: '/s' });
    assert.equal(installed.urlService.match({ path: '/S' }), null);
    assert.equal(installed.stateService.href('s'), '/s');
  });

  it('takes a policy on a router already set to strictMode(false)', () => {
    const router = withPlugins(new UIRouter(), viewsPlugin, urlRulesPlugin);
    router.urlService.config.strictMode(false);

    const installed = installServerLocation(router, {
      urlConfig: { trailingSlash: { pages: 'always' } },
    });

    installed.stateRegistry.register({ name: 's', url: '/s' });
    assert.equal(installed.stateService.href('s'), '/s/');
  });

  it('points a core router at the core entry, and leaves it unchanged', () => {
    const router = coreRouter();
    const plugins = router.getPlugin();
    const { locationService } = router;

    assert.throws(
      // SAFETY: what a JS caller can pass.
      () => installServerLocation(router as never, { url: '/x' }),
      {
        message:
          'installServerLocation: this is a @uirouter/core router; import installServerLocation from ui-router-server/location for it',
      },
    );
    assert.deepEqual(router.getPlugin(), plugins);
    assert.equal(router.locationService, locationService);
  });
});
