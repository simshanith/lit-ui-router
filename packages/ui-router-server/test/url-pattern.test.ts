import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { servicesPlugin, UIRouter } from '@uirouter/core';
import type {
  ParamType,
  RawParams,
  StateDeclaration,
  StateRule,
} from '@uirouter/core';

import {
  installServerLocation,
  serverLocationPlugin,
} from '../src/location.ts';
import {
  compileRedirects,
  compileRoutes as compileStringRoutes,
  execRoute,
  formatRoute,
  matchRoute,
} from '../src/redirects.ts';
import type { CompiledRoute, RouteDeclaration } from '../src/redirects.ts';
import { compileRouteTrie, routeTrie } from '../src/route-trie.ts';
import { redirectedTo, settle } from '../src/ssr.ts';
import { createHeadlessRouter, onceSettled } from '../src/headless.ts';
import type { UrlMatcherCompilerConfig } from '../src/url-matcher.ts';
import { urlPatternPlugin } from '../src/url-pattern-client.ts';
import {
  urlPatternCompiler,
  urlPatternMatcherCompiler,
} from '../src/url-pattern-server.ts';
import { urlPattern as url, urlPatternOf } from '../src/url-pattern.ts';
import type { UrlPatternUrl } from '../src/url-pattern.ts';
import { createServerRouter } from './server-router.ts';

// compileRoutes with the server compiler handed over, as a mount does.
const compileRoutes = (
  routes: readonly RouteDeclaration[],
  config?: UrlMatcherCompilerConfig,
): CompiledRoute[] =>
  compileStringRoutes(routes, config, { urlPattern: urlPatternCompiler });

// Runs `run` on a runtime with no global URLPattern.
const withoutUrlPattern = (run: () => void): void => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'URLPattern')!;
  Reflect.deleteProperty(globalThis, 'URLPattern');

  try {
    run();
  } finally {
    Object.defineProperty(globalThis, 'URLPattern', descriptor);
  }
};

// One factory per router: core mutates registrations ($$state).
const table = (): RouteDeclaration[] => [
  { name: 'home', url: url('/') },
  { name: 'users', url: url('/users', { query: ['sort'] }) },
  {
    name: 'users.detail',
    url: url('/:id'),
    params: { id: { type: 'int' } },
  },
  { name: 'users.detail.edit', url: url('/edit') },
  { name: 'users.new', url: url('/new') },
  { name: 'files', url: url('/files/:dir/:name.:ext') },
  { name: 'codes', url: url('/codes/:code([a-z]{3})') },
  { name: 'slug', url: url('/by/:slug') },
];

const routerFor = (states: StateDeclaration[] = table()): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(serverLocationPlugin);
  router.plugin(urlPatternPlugin);
  router.stateService.defaultErrorHandler(() => {});
  states.forEach((state) => router.stateRegistry.register(state));

  return router;
};

const coreMatch = (
  router: UIRouter,
  path: string,
  search: RawParams = {},
): { state: string; params: RawParams } | null => {
  const matched = router.urlService.match({ path, search, hash: '' });

  if (!matched) return null;
  // SAFETY: every rule in these routers is a state's url rule.
  const { state } = matched.rule as StateRule;

  // SAFETY: a state rule's match is its matcher's RawParams.
  return { state: state.name, params: matched.match as RawParams };
};

describe('urlPattern', () => {
  it('declares a state url with no cast, read back by urlPatternOf', () => {
    const state: StateDeclaration = {
      name: 'files',
      url: url('/files/:dir/:name.:ext', { query: ['q'] }),
    };

    assert.deepEqual(urlPatternOf(state.url), {
      pathname: '/files/:dir/:name.:ext',
      query: ['q'],
    });
    assert.equal(urlPatternOf('/files/:dir'), null);
  });

  it('accepts a URLPattern whose other components are wildcards', () => {
    const declared = url(new URLPattern({ pathname: '/users/:id' }));
    assert.equal(urlPatternOf(declared)?.pathname, '/users/:id');
  });

  for (const [pathname, reason] of [
    ['/files/*', /'\*' at index 7 is outside the supported subset/],
    ['/users/:id?', /modifier '\?' at index 10/],
    ['/users/:id+', /modifier '\+'/],
    ['/users/(\\d+)', /'\(' at index 7/],
    ['/users{/:id}?', /'\{' at index 6/],
    ['/users/:id(\\d+', /unclosed '\('/],
    ['/users/:', /a ':' without a \\w name at index 7/],
    ['/a/../b', /a '\.' or '\.\.' segment is outside the supported subset/],
    ['/a/.:ext', /a '\.' or '\.\.' segment/],
    ['/a/%2E/b', /a '\.' or '\.\.' segment/],
    ['/:id/..', /a '\.' or '\.\.' segment/],
  ] as const)
    it(`rejects ${pathname}`, () => {
      assert.throws(() => url(pathname), reason);
    });

  it('rejects components other than pathname', () => {
    assert.throws(
      () => url({ pathname: '/users', search: 'sort=:sort' }),
      /component 'search' must be absent or '\*'/,
    );
    assert.throws(
      () => url(new URLPattern({ pathname: '/a', hostname: 'x.test' })),
      /component 'hostname'/,
    );
  });

  it('keeps dots that are not a whole segment', () => {
    for (const pathname of [
      '/:name.:ext',
      '/:name..',
      '/.well-known/x',
      '/a/..b',
    ])
      assert.equal(urlPatternOf(url(pathname))?.pathname, pathname);
  });

  it('rejects relative pathnames', () => {
    assert.throws(() => url('users'), /must start with '\/'/);
  });

  it('rejects a repeated group or query name', () => {
    assert.throws(
      () => url('/a/:id/b/:id'),
      /URLPattern '\/a\/:id\/b\/:id': duplicate parameter name 'id'/,
    );
    assert.throws(
      () => url('/a/:id', { query: ['id'] }),
      /URLPattern '\/a\/:id': duplicate parameter name 'id'/,
    );
    assert.throws(
      () => url('/a', { query: ['q', 'q'] }),
      /URLPattern '\/a': duplicate parameter name 'q'/,
    );
  });

  it('rejects an invalid query name', () => {
    assert.throws(
      () => url('/users', { query: ['a b'] }),
      /URLPattern '\/users': invalid query name 'a b'/,
    );
  });

  it('rejects a trailing backslash, which escapes nothing', () => {
    assert.throws(() => url('/a\\'), /a literal '\\' at index 2/);
  });

  it('declares without a global URLPattern', () => {
    withoutUrlPattern(() => {
      assert.equal(urlPatternOf(url('/users/:id'))?.pathname, '/users/:id');
    });
  });
});

describe('urlPattern string coercion', () => {
  it('coerces to the pattern wrapped as urlPattern(...)', () => {
    const declared = url('/users/:id(\\d+)', { query: ['sort', 'q'] });

    assert.equal(String(declared), 'urlPattern(/users/:id(\\d+)?sort&q)');
    assert.equal(`${declared}#`, 'urlPattern(/users/:id(\\d+)?sort&q)#');
    assert.equal(
      declared + '/edit',
      'urlPattern(/users/:id(\\d+)?sort&q)/edit',
    );
    assert.equal(String(url('/users')), 'urlPattern(/users)');
  });

  it('stays a frozen plain declaration', () => {
    const declared = url('/users/:id', { query: ['q'] });
    const plain = { pathname: '/users/:id', query: ['q'] };

    assert.ok(Object.isFrozen(declared));
    assert.equal(Object.getPrototypeOf(declared), Object.prototype);
    assert.deepEqual(Object.keys(declared), ['pathname', 'query']);
    assert.deepEqual(declared, plain);
    assert.deepEqual(Object.assign({}, declared), plain);
    assert.equal(JSON.stringify(declared), JSON.stringify(plain));
  });

  it('clones as plain data that urlPatternOf does not recognise', () => {
    const clone = structuredClone(url('/users/:id'));

    assert.deepEqual(clone, { pathname: '/users/:id', query: [] });
    assert.equal(String(clone), '[object Object]');
    assert.equal(urlPatternOf(clone), null);
    assert.equal(urlPatternOf(JSON.parse(JSON.stringify(url('/a')))), null);
  });
});

describe('a coerced urlPattern() url used as a string url', () => {
  const declarations = (): UrlPatternUrl[] => [
    url('/users/:id'),
    url('/users/:id(\\d+)'),
    url('/users/:id', { query: ['sort', 'q'] }),
    url('/users/:id(\\d+)', { query: ['sort', 'q'] }),
  ];

  const paths = ['/', '/users/1', '/users/1/edit', '/users/1/old'];

  const bareRouter = (withPlugin: boolean): UIRouter => {
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(serverLocationPlugin);

    if (withPlugin) router.plugin(urlPatternPlugin);
    router.stateService.defaultErrorHandler(() => {});

    return router;
  };

  it('still fails core registration without the plugin, naming the pattern', () => {
    assert.throws(
      () =>
        bareRouter(false).stateRegistry.register({
          name: 'user',
          url: url('/users/:id', { query: ['q'] }),
        }),
      { message: "Invalid url 'urlPattern(/users/:id?q)' in state 'user'" },
    );
  });

  it('throws the mixed-chain error for a concatenated child with the plugin', () => {
    const user = { name: 'user', url: url('/users/:id(\\d+)') };
    const router = bareRouter(true);
    router.stateRegistry.register(user);

    assert.throws(
      () =>
        router.stateRegistry.register({
          name: 'user.edit',
          url: user.url + '/edit',
        }),
      {
        message:
          "String url 'urlPattern(/users/:id(\\d+))/edit' can't extend URLPattern url '/users/:id(\\d+)'; declare the child with urlPattern()",
      },
    );
  });

  it('compiles on core but matches no path, with or without the plugin', () => {
    for (const withPlugin of [false, true])
      for (const declared of declarations()) {
        const router = bareRouter(withPlugin);
        router.stateRegistry.register({ name: 'top', url: declared + '/edit' });
        router.stateRegistry.register({ name: 'app', url: '/app' });
        router.stateRegistry.register({
          name: 'app.edit',
          url: declared + '/edit',
        });

        for (const path of paths)
          assert.equal(
            router.urlService.match({ path, search: {}, hash: '' }),
            null,
            `${String(declared)} matched ${path}`,
          );
      }
  });

  it('formats an href that shows the wrapper', () => {
    const router = bareRouter(false);
    router.stateRegistry.register({
      name: 'top',
      url: url('/users/:id') + '/edit',
    });

    assert.equal(
      router.stateService.href('top', { id: '1' }),
      'urlPattern(/users/1)/edit',
    );
  });

  it('throws on the server compiler unless prefixed, then matches no path', () => {
    for (const declared of declarations()) {
      for (const routes of [
        [{ name: 'top', url: declared + '/edit' }],
        [
          { name: 'app', url: '/app' },
          { name: 'app.edit', url: declared + '/edit' },
        ],
      ]) {
        const name = routes.at(-1)!.name;

        assert.throws(() => compileRoutes(routes), {
          message: `Route '${name}': url '${String(declared)}/edit' must start with '/' or '?'`,
        });
      }

      const routes = compileRoutes([{ name: 'top', url: '/' + declared }]);

      for (const path of paths) assert.equal(matchRoute(routes, path), null);
    }
  });

  it('never matches as a redirect rule pattern', () => {
    for (const declared of declarations()) {
      const redirect = compileRedirects({
        routes: [{ name: 'user', url: '/users/:id' }],
        rules: [{ pattern: declared + '/old', to: 'user' }],
      });

      for (const path of paths) assert.equal(redirect(path), null);
    }
  });

  it('registers a dead future state without the plugin', () => {
    const router = bareRouter(false);
    router.stateRegistry.register({ name: 'users.**', url: url('/users') });

    for (const path of paths)
      assert.equal(
        router.urlService.match({ path, search: {}, hash: '' }),
        null,
      );
  });

  it('reads as the wrapper in a hand-built href, while href() formats', () => {
    const user = { name: 'user', url: url('/users/:id') };
    const router = bareRouter(true);
    router.stateRegistry.register(user);

    assert.equal(`<a href="${user.url}">`, '<a href="urlPattern(/users/:id)">');
    assert.equal(router.stateService.href('user', { id: '1' }), '/users/1');
  });
});

describe('urlPatternPlugin in a @uirouter/core router', () => {
  it('builds urls core accepts as matchers', () => {
    const router = routerFor();

    const { url: matcher } =
      router.stateRegistry.get('users.detail').$$state!();

    // oxlint-disable-next-line typescript/no-deprecated -- isMatcher is the check core's state builder runs
    assert.ok(router.urlMatcherFactory.isMatcher(matcher));
    assert.equal(matcher.toString(), '/users/:id?sort');
  });

  it('matches with URLPattern, nesting children under the parent pathname', () => {
    const router = routerFor();
    assert.deepEqual(coreMatch(router, '/'), { state: 'home', params: {} });
    assert.deepEqual(coreMatch(router, '/users', { sort: 'name' }), {
      state: 'users',
      params: { sort: 'name' },
    });
    assert.deepEqual(coreMatch(router, '/users/42/edit'), {
      state: 'users.detail.edit',
      params: { id: 42, sort: undefined },
    });
    assert.deepEqual(coreMatch(router, '/files/docs/a.b.c'), {
      state: 'files',
      params: { dir: 'docs', name: 'a', ext: 'b.c' },
    });
    assert.deepEqual(coreMatch(router, '/by/a%20b'), {
      state: 'slug',
      params: { slug: 'a b' },
    });
    assert.equal(coreMatch(router, '/users/abc'), null);
    assert.equal(coreMatch(router, '/codes/abcd'), null);
    assert.equal(coreMatch(router, '/users/42/'), null);
  });

  it("sorts with core's specificity: a static segment beats a group", () => {
    const router = routerFor();
    assert.equal(coreMatch(router, '/users/new')?.state, 'users.new');
  });

  it('formats hrefs, null for values the pattern or type rejects', () => {
    const { stateService } = routerFor();
    assert.equal(stateService.href('users.detail', { id: 7 }), '/users/7');
    assert.equal(
      stateService.href('users.detail.edit', { id: 7, sort: 'name' }),
      '/users/7/edit?sort=name',
    );
    assert.equal(stateService.href('slug', { slug: 'a b' }), '/by/a%20b');
    assert.equal(stateService.href('codes', { code: 'abc' }), '/codes/abc');
    assert.equal(stateService.href('codes', { code: 'abcd' }), null);
    assert.equal(stateService.href('users.detail', { id: 'x' }), null);
  });

  it('transitions from a url with typed params', async () => {
    const router = routerFor();
    const settled = onceSettled(router);
    router.urlService.url('/users/42?sort=name');
    router.urlService.sync();
    assert.ok(await settled);
    const { current, params } = router.globals;
    assert.equal(current.name, 'users.detail');
    assert.equal(params.id, 42);
    assert.equal(params.sort, 'name');
  });

  it('honors non-strict and case-insensitive url config', () => {
    const router = new UIRouter();
    router.urlService.config.strictMode(false);
    router.urlService.config.caseInsensitive(true);
    router.plugin(urlPatternPlugin);
    router.stateRegistry.register({ name: 'users', url: url('/users') });
    assert.equal(coreMatch(router, '/USERS/')?.state, 'users');
  });

  it("leaves string urls to core's builder", () => {
    const router = routerFor([
      { name: 'legacy', url: '/legacy/{id:int}' },
      { name: 'modern', url: url('/modern/:id') },
    ]);

    assert.deepEqual(coreMatch(router, '/legacy/3'), {
      state: 'legacy',
      params: { id: 3 },
    });
    assert.equal(router.stateService.href('modern', { id: 'x' }), '/modern/x');
  });

  it('rejects a URLPattern child under a string url', () => {
    assert.throws(
      () =>
        routerFor([
          { name: 'a', url: '/a' },
          { name: 'a.b', url: url('/b') },
        ]),
      /State 'a.b': URLPattern url '\/b' can't extend string url '\/a'/,
    );
  });

  it('rejects a string child under a URLPattern url', () => {
    assert.throws(
      () =>
        routerFor([
          { name: 'a', url: url('/a') },
          { name: 'a.b', url: '/b' },
        ]),
      /String url '\/b' can't extend URLPattern url '\/a'/,
    );
  });

  it('rejects a future state with a URLPattern url', () => {
    assert.throws(
      () => routerFor([{ name: 'reports.**', url: url('/reports') }]),
      /State 'reports\.\*\*': a future state's url can't be a URLPattern url/,
    );
  });

  it('rejects a group with both a regexp and a declared type', () => {
    assert.throws(
      () =>
        routerFor([
          {
            name: 'a',
            url: url('/a/:id(\\d+)'),
            params: { id: { type: 'int' } },
          },
        ]),
      /State 'a': URLPattern group ':id' takes a regexp or a declared type, not both/,
    );
  });

  it('rejects defaults and arrays on path groups', () => {
    assert.throws(
      () => routerFor([{ name: 'a', url: url('/a/:id'), params: { id: 'x' } }]),
      /group ':id' is required, so it can't declare a default/,
    );
    assert.throws(
      () =>
        routerFor([
          { name: 'a', url: url('/a/:id'), params: { id: { array: true } } },
        ]),
      /group ':id' can't be an array param/,
    );
  });

  it('names the polyfill when the runtime has no URLPattern', () => {
    withoutUrlPattern(() =>
      assert.throws(() => routerFor(), /load 'urlpattern-polyfill'/),
    );
  });

  it('reads its params, inherited or own, and is never the root url', () => {
    const { url: matcher } =
      routerFor().stateRegistry.get('users.detail').$$state!();

    assert.equal(matcher.isRoot(), false);
    assert.equal(matcher.parameter('sort')?.id, 'sort');
    assert.equal(matcher.parameter('sort', { inherit: false }), null);
    assert.equal(matcher.parameter('id', { inherit: false })?.id, 'id');
    assert.equal(matcher.parameter('nope'), null);
  });

  it('carries the hash through match and href', () => {
    const router = routerFor();
    assert.deepEqual(
      router.urlService.match({ path: '/by/a', search: {}, hash: 'top' })
        ?.match,
      { slug: 'a', '#': 'top' },
    );
    assert.equal(
      router.stateService.href('slug', { slug: 'a', '#': 'top' }),
      '/by/a#top',
    );
  });

  // A string type core leaves unencoded.
  const rawRouter = (states: StateDeclaration[]): UIRouter => {
    const router = new UIRouter();
    const { config } = router.urlService;
    // SAFETY: core types its type registry's getter as any; 'string' is a built-in ParamType.
    const string = config.type('string') as ParamType;
    config.type('raw', {
      encode: (value: string) => value,
      decode: (value: string) => value,
      is: (value: string) => string.is(value),
      equals: (a: string, b: string) => a === b,
      pattern: string.pattern,
      raw: true,
    });
    router.plugin(servicesPlugin);
    router.plugin(serverLocationPlugin);
    router.plugin(urlPatternPlugin);
    states.forEach((state) => router.stateRegistry.register(state));

    return router;
  };

  it('encodes query params as core does: replace, squash, arrays and raw', () => {
    const router = rawRouter([
      {
        name: 'list',
        url: url('/list', { query: ['sort', 'page', 'tag', 'raw'] }),
        params: {
          sort: { value: 'name', squash: true },
          page: { value: '1' },
          tag: { array: true },
          raw: { type: 'raw' },
        },
      },
    ]);

    assert.deepEqual(
      coreMatch(router, '/list', { sort: '', tag: ['a', 'b'] }),
      {
        state: 'list',
        params: { sort: 'name', page: '1', tag: ['a', 'b'], raw: undefined },
      },
    );
    assert.equal(
      router.stateService.href('list', { tag: ['a b', 'c'], raw: 'x/y' }),
      '/list?page=1&tag=a%20b&tag=c&raw=x/y',
    );
  });

  it('decodes path groups only when the url config decodes params', () => {
    const router = new UIRouter();
    router.urlService.config._decodeParams = false;
    router.plugin(urlPatternPlugin);
    router.stateRegistry.register({ name: 'slug', url: url('/by/:slug') });
    assert.deepEqual(coreMatch(router, '/by/a%20b')?.params, { slug: 'a%20b' });
  });

  // As @uirouter/angularjs: $location hands core a decoded path.
  const decodedRouter = (states: StateDeclaration[] = table()): UIRouter => {
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(serverLocationPlugin);
    const { config } = router.urlService;
    config._decodeParams = false;
    // SAFETY: core types its type registry's getter as any; 'path' is a built-in ParamType.
    const pathType = config.type('path') as ParamType;
    // Ng1LocationServices.monkeyPatchPathParameterType: '/' round-trips as ~2F.
    pathType.encode = (value: string) =>
      value.replace(/~|\//g, (m) => (m === '~' ? '~~' : '~2F'));
    pathType.decode = (value: string) =>
      value.replace(/~~|~2F/g, (m) => (m === '~~' ? '~' : '/'));
    router.plugin(urlPatternPlugin);
    states.forEach((state) => router.stateRegistry.register(state));

    return router;
  };

  it('matches a decoded path as the same path encoded matches with decoding on', () => {
    const decoded = decodedRouter();
    const encoded = routerFor();

    const pairs = [
      ['/users/42', '/users/42'],
      ['/users/4x', '/users/4x'],
      ['/codes/abc', '/codes/abc'],
      ['/codes/é', '/codes/%C3%A9'],
      ['/by/café', '/by/caf%C3%A9'],
      ['/by/100%', '/by/100%25'],
      ['/by/what?', '/by/what%3F'],
      ['/by/a#b', '/by/a%23b'],
      ['/by/a b', '/by/a%20b'],
      ['/by/a%20b', '/by/a%2520b'],
      ['/by/:@$&+,;=', '/by/:@$&+,;='],
      ['/files/d/n.tar gz', '/files/d/n.tar%20gz'],
      ['/by/../users/42', '/by/../users/42'],
      ['/by/./x', '/by/./x'],
    ];

    for (const [path, spelled] of pairs)
      assert.deepEqual(
        coreMatch(decoded, path),
        coreMatch(encoded, spelled),
        path,
      );

    assert.deepEqual(coreMatch(decoded, '/by/100%'), {
      state: 'slug',
      params: { slug: '100%' },
    });
    assert.deepEqual(coreMatch(decoded, '/users/42'), {
      state: 'users.detail',
      params: { id: 42, sort: undefined },
    });
    assert.equal(coreMatch(decoded, '/codes/é'), null);
    assert.equal(coreMatch(decoded, '/by/../users/42'), null);
  });

  it('rejects a decoded path when a regexp group splits an escape', () => {
    const router = decodedRouter([
      { name: 'split', url: url('/r/:a(.{3}):b(.*)') },
    ]);

    assert.equal(coreMatch(router, '/r/é'), null);
    assert.deepEqual(coreMatch(router, '/r/abcd')?.params, {
      a: 'abc',
      b: 'd',
    });
  });

  it('matches literals the engine keeps as written in a decoded path', () => {
    const router = decodedRouter([{ name: 'at', url: url('/at/@:name') }]);
    assert.deepEqual(coreMatch(router, '/at/@a:b+c'), {
      state: 'at',
      params: { name: 'a:b+c' },
    });
  });

  it('round-trips hrefs through a decoded path, slashes as ~2F', () => {
    const router = decodedRouter();

    for (const slug of ['café', 'a/b', 'a~b', '100%', 'what?', 'a#b', 'a b']) {
      const href = router.stateService.href('slug', { slug });
      // $location.path() decodes each segment.
      const path = href.split('/').map(decodeURIComponent).join('/');
      assert.deepEqual(coreMatch(router, path)?.params, { slug }, href);
    }

    assert.equal(
      router.stateService.href('slug', { slug: 'a/b' }),
      '/by/a~2Fb',
    );
  });

  it('returns the live plugin when applied twice, a fresh one once disposed', () => {
    const router = new UIRouter();
    const first = router.plugin(urlPatternPlugin);
    assert.equal(router.plugin(urlPatternPlugin), first);
    first.dispose?.(router);
    assert.throws(() =>
      router.stateRegistry.register({ name: 'a', url: url('/a') }),
    );

    const second = router.plugin(urlPatternPlugin);
    assert.notEqual(second, first);
    router.stateRegistry.register({ name: 'b', url: url('/b') });
    assert.equal(coreMatch(router, '/b')?.state, 'b');
  });

  it('formats raw path groups unencoded, and null for an empty group', () => {
    const { stateService } = rawRouter([
      { name: 'raw', url: url('/raw/:id'), params: { id: { type: 'raw' } } },
      { name: 'slug', url: url('/by/:slug') },
    ]);

    assert.equal(stateService.href('raw', { id: 'a@b' }), '/raw/a@b');
    assert.equal(stateService.href('slug', { slug: '' }), null);
  });

  it("hands urls back to core's builder once disposed", () => {
    const router = new UIRouter();
    router.plugin(urlPatternPlugin).dispose?.(router);
    assert.throws(() =>
      router.stateRegistry.register({ name: 'a', url: url('/a') }),
    );
  });

  it('names the state when the engine rejects the pattern', () => {
    assert.throws(
      () => routerFor([{ name: 'a', url: url('/a/:id([)') }]),
      /^Error: State 'a': /,
    );
  });

  it('rejects a param id a parent url already declares', () => {
    assert.throws(
      () =>
        routerFor([
          { name: 'a', url: url('/a/:id') },
          { name: 'a.b', url: url('/b/:id') },
        ]),
      /State 'a\.b': duplicate parameter name 'id' in URLPattern url '\/a\/:id\/b\/:id'/,
    );
    assert.throws(
      () =>
        routerFor([
          { name: 'a', url: url('/a', { query: ['sort'] }) },
          { name: 'a.b', url: url('/b', { query: ['sort'] }) },
        ]),
      /State 'a\.b': duplicate parameter name 'sort'/,
    );
  });

  it('formats the spelling the engine matches', () => {
    const router = routerFor([
      { name: 'cafe', url: url('/café/:id') },
      { name: 'spaced', url: url('/a b') },
    ]);

    const href = router.stateService.href('cafe', { id: 'x y' });
    assert.equal(href, '/caf%C3%A9/x%20y');
    assert.deepEqual(coreMatch(router, href), {
      state: 'cafe',
      params: { id: 'x y' },
    });
    assert.equal(router.stateService.href('spaced'), '/a%20b');
  });
});

describe('server tiers over urlPattern routes', () => {
  // String states beside URLPattern states, in one table.
  const mixedTable = (): RouteDeclaration[] => [
    ...table(),
    { name: 'legacy', url: '/legacy/{id:int}' },
    { name: 'legacy.edit', url: '/edit' },
    { name: 'shell', url: '' },
    { name: 'shell.about', url: url('/about') },
    { name: 'colon', url: url('/time/\\:now') },
  ];

  const paths: string[] = [
    '/',
    '/users',
    '/users/42',
    '/users/42/edit',
    '/users/new',
    '/users/abc',
    '/files/docs/a.b.c',
    '/codes/abc',
    '/codes/abcd',
    '/by/a%20b',
    '/by/',
    '/legacy/3',
    '/legacy/3/edit',
    '/legacy/x',
    '/about',
    '/time/:now',
    '/nope',
    // Paths the engine would rewrite before matching: no route of either kind takes them.
    '/users/../about',
    '/legacy/%2e%2E/about',
    '/./about',
    '/by/a b',
    '/by/é',
  ];

  it('scan, trie and a core router with the plugin agree on a mixed table', () => {
    const router = routerFor(mixedTable());
    const routes = compileRoutes(mixedTable());
    const trie = compileRouteTrie(routes);
    assert.deepEqual(trie.inexpressible, []);

    for (const path of paths) {
      const engine = coreMatch(router, path);
      assert.deepEqual(matchRoute(routes, path), engine, path);
      assert.deepEqual(trie.match(path), engine, path);
    }
  });

  it('configures each url param from the state whose url declares it, as core does', () => {
    // A descendant redeclaring an ancestor's group or query param, and one declaring an undeclared ancestor group.
    const owners = (): RouteDeclaration[] => [
      {
        name: 'org',
        url: url('/orgs/:org', { query: ['view'] }),
        params: { org: { type: 'int' }, view: { type: 'int' } },
      },
      {
        name: 'org.team',
        url: url('/teams/:team'),
        params: { org: { type: 'string' }, view: { type: 'string' } },
      },
      { name: 'repo', url: url('/repos/:repo') },
      {
        name: 'repo.issue',
        url: url('/issues/:issue'),
        params: { repo: { type: 'int' }, issue: { type: 'int' } },
      },
    ];

    const router = routerFor(owners());
    const routes = compileRoutes(owners());
    const trie = compileRouteTrie(routes);

    for (const path of [
      '/orgs/7/teams/core',
      '/orgs/x/teams/core',
      '/repos/7/issues/3',
      '/repos/x/issues/3',
      '/repos/x/issues/y',
    ]) {
      const engine = coreMatch(router, path);
      assert.deepEqual(matchRoute(routes, path), engine, path);
      assert.deepEqual(trie.match(path), engine, path);
    }

    const team = routes.find((route) => route.name === 'org.team')!;
    const issue = routes.find((route) => route.name === 'repo.issue')!;

    for (const [state, route, values] of [
      ['org.team', team, { org: 'x', team: 'core' }],
      ['org.team', team, { org: 7, team: 'core', view: 2 }],
      ['repo.issue', issue, { repo: 'x', issue: 3 }],
    ] as const)
      assert.equal(
        formatRoute(route, values),
        router.stateService.href(state, values),
        `${state} ${JSON.stringify(values)}`,
      );
  });

  it("serves an abstract urlPattern state's children and never the state itself", async () => {
    const abstractTable = (): RouteDeclaration[] => [
      { name: 'org', url: url('/orgs/:org'), abstract: true },
      { name: 'org.home', url: url('/') },
      { name: 'org.team', url: url('/teams/:team') },
    ];

    const router = routerFor(abstractTable());
    const routes = compileRoutes(abstractTable());
    const trie = compileRouteTrie(routes);
    assert.deepEqual(
      routes.map((route) => route.name),
      ['org.home', 'org.team'],
    );

    for (const path of ['/orgs/7', '/orgs/7/', '/orgs/7/teams/core']) {
      const engine = coreMatch(router, path);
      assert.deepEqual(matchRoute(routes, path), engine, path);
      assert.deepEqual(trie.match(path), engine, path);
    }

    assert.equal(matchRoute(routes, '/orgs/7'), null);

    for (const strategy of ['matcher', 'simulate'] as const) {
      const server = createServerRouter({
        mounts: {
          '/app': {
            routes: abstractTable(),
            strategy,
            ignoreDiagnostics: ['bareBaseNotFound'],
            urlPattern: urlPatternCompiler,
          },
        },
      });

      for (const [path, kind] of [
        ['/app/orgs/7/teams/core', 'shell'],
        ['/app/orgs/7/', 'shell'],
        ['/app/orgs/7', 'notFound'],
      ] as const)
        assert.equal(
          (await server.resolve(path)).kind,
          kind,
          `${strategy} ${path}`,
        );
    }
  });

  it('rejects urlPattern children under an abstract string url', () => {
    assert.throws(
      () =>
        compileRoutes([
          { name: 'a', url: '/a', abstract: true },
          { name: 'a.b', url: url('/b') },
        ]),
      /Route 'a\.b': URLPattern url '\/b' can't extend string url '\/a'/,
    );
  });

  it('agrees on non-strict and case-insensitive configs', () => {
    for (const config of [{ strict: false }, { caseInsensitive: true }]) {
      const router = new UIRouter();
      router.plugin(servicesPlugin);
      router.urlService.config.strictMode(config.strict ?? true);
      router.urlService.config.caseInsensitive(config.caseInsensitive ?? false);
      router.plugin(urlPatternPlugin);
      mixedTable().forEach((state) => router.stateRegistry.register(state));
      const routes = compileRoutes(mixedTable(), config);

      for (const path of [...paths, '/users/42/', '/USERS/42', '/About/']) {
        assert.deepEqual(
          matchRoute(routes, path),
          coreMatch(router, path),
          `${JSON.stringify(config)} ${path}`,
        );
      }
    }
  });

  it('never matches a path the engine would rewrite first', () => {
    const router = routerFor(mixedTable());
    const routes = compileRoutes(mixedTable());

    for (const path of ['/users/../about', '/./about', '/by/a b']) {
      assert.equal(matchRoute(routes, path), null, path);
      assert.equal(coreMatch(router, path), null, path);
    }

    assert.equal(matchRoute(routes, '/by/a%20b')?.state, 'slug');
  });

  it('expresses literals the engine keeps as written in the trie', () => {
    const routes = compileRoutes([
      { name: 'bracket', url: url('/docs/[id]') },
      { name: 'pipe', url: url('/a|b/:id') },
    ]);

    const trie = compileRouteTrie(routes);
    assert.deepEqual(trie.inexpressible, []);

    for (const path of ['/docs/[id]', '/a|b/1', '/docs/%5Bid%5D'])
      assert.deepEqual(trie.match(path), matchRoute(routes, path), path);
    assert.equal(trie.match('/docs/[id]')?.state, 'bracket');
  });

  it('keeps routes the trie would mis-prune out of it', () => {
    const { inexpressible } = compileRouteTrie(
      compileRoutes([
        { name: 'any', url: url('/any/:rest(.*)') },
        { name: 'cafe', url: url('/café') },
      ]),
    );

    assert.deepEqual(
      inexpressible.map(({ route, reason }) => [route.name, reason]),
      [
        ['any', 'slash-spanning-param'],
        ['cafe', 'encoded-literal'],
      ],
    );
  });

  it('names an encoded literal when routeTrie refuses it', () => {
    assert.throws(
      () =>
        createServerRouter({
          mounts: {
            '/app': {
              routes: [{ name: 'cafe', url: url('/café') }],
              routeIndex: routeTrie,
              urlPattern: urlPatternCompiler,
            },
          },
        }),
      {
        message:
          "Mount '/app': routeTrie can't express route 'cafe' ('/café'): its literal text holds a character URLPattern encodes",
      },
    );
  });

  it('formats redirect targets through the engine', async () => {
    const server = createServerRouter({
      mounts: {
        '/app': {
          routes: [
            ...table(),
            { name: 'old', url: '/old/:id', redirectTo: 'users.detail' },
            { name: 'bad', url: '/bad/:code', redirectTo: 'codes' },
            { name: 'empty', url: '/empty/{slug:[a-z]*}', redirectTo: 'slug' },
          ],
          ignoreDiagnostics: ['bareBaseNotFound'],
          urlPattern: urlPatternCompiler,
        },
      },
    });

    assert.deepEqual(await server.resolve('/app/old/7'), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/users/7',
      status: 302,
    });
    assert.notEqual((await server.resolve('/app/bad/abcd')).kind, 'redirect');
    assert.notEqual((await server.resolve('/app/empty/')).kind, 'redirect');
  });

  it('rejects mixing the two url syntaxes in one chain', () => {
    assert.throws(
      () =>
        compileRoutes([
          { name: 'a', url: '/a' },
          { name: 'a.b', url: url('/b') },
        ]),
      /Route 'a\.b': URLPattern url '\/b' can't extend string url '\/a'/,
    );
    assert.throws(
      () =>
        compileRoutes([
          { name: 'a', url: url('/a') },
          { name: 'a.b', url: '/b' },
        ]),
      /Route 'a\.b': string url '\/b' can't extend URLPattern url '\/a'/,
    );
  });

  it('applies the subset rules at compile', () => {
    assert.throws(
      () =>
        compileRoutes([
          {
            name: 'a',
            url: url('/a/:id(\\d+)'),
            params: { id: { type: 'int' } },
          },
        ]),
      /Route 'a': URLPattern group ':id' takes a regexp or a declared type, not both/,
    );
    assert.throws(
      () =>
        compileRoutes([{ name: 'a', url: url('/a/:id'), params: { id: 'x' } }]),
      /group ':id' is required, so it can't declare a default/,
    );
    assert.throws(
      () => compileRoutes([{ name: 'a', url: url('/a/:id([)') }]),
      /^Error: Route 'a': /,
    );
  });

  it('rejects a param id an ancestor url already declares', () => {
    assert.throws(
      () =>
        compileRoutes([
          { name: 'a', url: url('/a/:id') },
          { name: 'a.b', url: url('/b/:id') },
        ]),
      /Route 'a\.b': duplicate parameter name 'id' in URLPattern url '\/a\/:id\/b\/:id'/,
    );
    assert.throws(
      () =>
        compileRoutes([
          { name: 'a', url: url('/a/:id') },
          { name: 'a.b', url: url('/b', { query: ['id'] }) },
        ]),
      /Route 'a\.b': duplicate parameter name 'id'/,
    );
  });

  it('formats the spelling the engine matches', async () => {
    const routes = [
      { name: 'cafe', url: url('/café/:id') },
      { name: 'old', url: '/old/:id', redirectTo: 'cafe' },
    ];

    const [cafe] = compileRoutes(routes);
    const href = formatRoute(cafe, { id: 'x y' });
    assert.equal(href, '/caf%C3%A9/x%20y');
    assert.deepEqual(execRoute(cafe, '/caf%C3%A9/x%20y'), { id: 'x y' });

    const server = createServerRouter({
      mounts: {
        '/app': {
          routes,
          urlPattern: urlPatternCompiler,
          ignoreDiagnostics: ['bareBaseNotFound'],
        },
      },
    });

    assert.deepEqual(await server.resolve('/app/old/7'), {
      kind: 'redirect',
      mount: '/app',
      location: '/app/caf%C3%A9/7',
      status: 302,
    });
  });

  it('names the polyfill when the runtime has no URLPattern', () => {
    withoutUrlPattern(() => {
      assert.throws(() => compileRoutes(table()), /load 'urlpattern-polyfill'/);
      assert.equal(compileRoutes([{ name: 'plain', url: '/plain' }]).length, 1);
    });
  });

  it('names the compiler option when a urlPattern() url compiles without it', () => {
    const expected =
      /Route 'users\.detail': a urlPattern\(\) url needs the server compiler; pass urlPattern: urlPatternCompiler from 'ui-router-server\/url-pattern\/server'/;

    const routes = [
      { name: 'users', url: '' },
      { name: 'users.detail', url: url('/users/:id') },
    ];

    assert.throws(() => compileStringRoutes(routes), expected);
    assert.throws(() => compileRedirects({ routes }), expected);

    for (const strategy of ['matcher', 'simulate'] as const)
      assert.throws(
        () => createServerRouter({ mounts: { '/app': { routes, strategy } } }),
        expected,
      );
  });

  it('rejects an object url that urlPattern() did not build', () => {
    // SAFETY: a stand-in for a declaration from another copy of the package.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- an object behind the url's string type, as urlPattern() returns
    const foreign = { pathname: '/a', query: [] } as unknown as string;

    assert.throws(
      () => compileRoutes([{ name: 'a', url: foreign }]),
      /Route 'a': its url is an object urlPattern\(\) did not build/,
    );
  });

  it('matches and formats a compiled route of either kind', () => {
    const [detail, legacy] = compileRoutes([
      {
        name: 'detail',
        url: url('/users/:id', { query: ['sort'] }),
        params: { id: { type: 'int' } },
      },
      { name: 'legacy', url: '/legacy/{id:int}' },
    ]);

    assert.equal(detail.pattern, '/users/:id?sort');
    assert.deepEqual(execRoute(detail, '/users/42'), {
      id: 42,
      sort: undefined,
    });
    assert.equal(execRoute(detail, '/users/abc'), null);
    assert.equal(
      formatRoute(detail, { id: 7, sort: 'name', '#': 'top' }),
      '/users/7?sort=name#top',
    );
    assert.equal(formatRoute(detail, { id: 'x' }), null);
    assert.equal(formatRoute(detail), null);
    assert.deepEqual(execRoute(legacy, '/legacy/3'), { id: 3 });
    assert.equal(formatRoute(legacy, { id: 3 }), '/legacy/3');
  });

  for (const strategy of ['matcher', 'simulate'] as const)
    it(`follows the trailing-slash policy with the ${strategy} strategy`, async () => {
      const server = createServerRouter({
        mounts: {
          '/app': {
            routes: [
              ...table(),
              { name: 'old', url: url('/old/:id'), redirectTo: 'users.detail' },
            ],
            strategy,
            config: { strict: false, trailingSlash: { pages: 'always' } },
            urlPattern: urlPatternCompiler,
            ignoreDiagnostics: ['bareBaseNotFound'],
          },
        },
      });

      assert.deepEqual(await server.resolve('/app/users/42'), {
        kind: 'redirect',
        mount: '/app',
        location: '/app/users/42/',
        status: 308,
      });
      assert.equal((await server.resolve('/app/users/42/')).kind, 'shell');
      assert.deepEqual(await server.resolve('/app/old/7'), {
        kind: 'redirect',
        mount: '/app',
        location: '/app/users/7/',
        status: 302,
      });
    });

  it('formats hrefs in the policy spelling when the plugin goes on first', () => {
    const router = createHeadlessRouter(
      table(),
      { strict: false, trailingSlash: { pages: 'always' } },
      { urlPattern: urlPatternCompiler },
    );

    assert.equal(
      router.stateService.href('users.detail', { id: 7, sort: 'name' }),
      '/users/7/?sort=name',
    );
  });

  it('applies the plugin to a headless router handed the compiler', async () => {
    const router = createHeadlessRouter(
      table(),
      {},
      { urlPattern: urlPatternCompiler },
    );

    const settled = onceSettled(router);
    router.urlService.url('/users/42');
    router.urlService.sync();
    assert.ok(await settled);
    assert.equal(router.globals.current.name, 'users.detail');
    assert.throws(() => createHeadlessRouter(table()));
  });

  for (const strategy of ['matcher', 'simulate'] as const)
    it(`resolves verdicts with the ${strategy} strategy`, async () => {
      const server = createServerRouter({
        mounts: {
          '/app': {
            routes: mixedTable(),
            strategy,
            urlPattern: urlPatternCompiler,
          },
        },
      });

      for (const [path, kind] of [
        ['/app/users/42/edit', 'shell'],
        ['/app/legacy/3/edit', 'shell'],
        ['/app/about', 'shell'],
        ['/app/users/abc', 'notFound'],
        ['/app/codes/abcd', 'notFound'],
      ] as const)
        assert.equal((await server.resolve(path)).kind, kind, path);
    });

  describe('urlPatternMatcherCompiler', () => {
    const noPlugin =
      /urlPattern: urlPatternCompiler; urlPatternMatcherCompiler carries no client plugin|urlPattern needs urlPatternCompiler; urlPatternMatcherCompiler carries no client plugin/;

    it('carries the compiler without the client plugin', () => {
      assert.deepEqual(Object.keys(urlPatternMatcherCompiler), ['compile']);
      assert.equal(
        urlPatternMatcherCompiler.compile,
        urlPatternCompiler.compile,
      );
    });

    it('compiles route tables as urlPatternCompiler does', () => {
      const routes = compileStringRoutes(mixedTable(), undefined, {
        urlPattern: urlPatternMatcherCompiler,
      });

      for (const path of ['/users/42/edit', '/legacy/3/edit', '/users/abc'])
        assert.deepEqual(
          matchRoute(routes, path),
          matchRoute(compileRoutes(mixedTable()), path),
          path,
        );
    });

    it("resolves verdicts on a 'matcher' mount", async () => {
      const server = createServerRouter({
        mounts: {
          '/app': {
            routes: mixedTable(),
            urlPattern: urlPatternMatcherCompiler,
          },
        },
      });

      for (const [path, kind] of [
        ['/app/users/42/edit', 'shell'],
        ['/app/legacy/3/edit', 'shell'],
        ['/app/about', 'shell'],
        ['/app/users/abc', 'notFound'],
        ['/app/codes/abcd', 'notFound'],
      ] as const)
        assert.equal((await server.resolve(path)).kind, kind, path);
    });

    it("throws at construction on a 'simulate' mount, naming urlPatternCompiler", () => {
      assert.throws(
        () =>
          createServerRouter({
            mounts: {
              '/app': {
                routes: mixedTable(),
                strategy: 'simulate',
                urlPattern: urlPatternMatcherCompiler,
              },
            },
          }),
        {
          message:
            "Mount '/app': a 'simulate' mount needs urlPattern: urlPatternCompiler; urlPatternMatcherCompiler carries no client plugin",
        },
      );
    });

    it('throws from createHeadlessRouter and installServerLocation, naming urlPatternCompiler', () => {
      assert.throws(
        () =>
          createHeadlessRouter(table(), undefined, {
            // @ts-expect-error -- the matcher-only compiler has no plugin
            urlPattern: urlPatternMatcherCompiler,
          }),
        noPlugin,
      );

      const router = new UIRouter();
      assert.throws(
        () =>
          installServerLocation(router, {
            url: '/users/42',
            // @ts-expect-error -- the matcher-only compiler has no plugin
            urlPattern: urlPatternMatcherCompiler,
          }),
        noPlugin,
      );
    });
  });
});

describe('settle and redirectedTo over urlPattern states', () => {
  const later = <T>(value: T): Promise<T> =>
    new Promise((resolve) => {
      setTimeout(() => resolve(value), 5);
    });

  it('reports a redirectTo between urlPattern states with its status', async () => {
    const router = routerFor([
      ...table(),
      {
        name: 'old',
        url: url('/old/:id'),
        redirectTo: 'users.detail',
        redirectStatusCode: 301,
      },
    ]);

    assert.deepEqual(redirectedTo(router, await settle(router, '/old/7')), {
      url: '/users/7',
      status: 301,
    });
  });

  it('reports nothing when a lazy urlPattern state retries itself', async () => {
    const router = routerFor([
      ...table(),
      { name: 'lazy', url: url('/lazy/:id'), lazyLoad: () => later({}) },
    ]);

    const transition = await settle(router, '/lazy/3');
    assert.equal(transition.to().name, 'lazy');
    assert.notEqual(transition.redirectedFrom(), null);
    assert.equal(redirectedTo(router, transition), undefined);
  });

  it('reports nothing when a future state loads the urlPattern state the url matched', async () => {
    const router = routerFor([
      ...table(),
      {
        name: 'reports.**',
        url: '/reports',
        lazyLoad: () =>
          later({
            states: [
              { name: 'reports', url: url('/reports') },
              { name: 'reports.detail', url: url('/detail/:id') },
            ],
          }),
      },
    ]);

    const transition = await settle(router, '/reports/detail/7');
    assert.equal(transition.to().name, 'reports.detail');
    assert.equal(redirectedTo(router, transition), undefined);
  });
});
