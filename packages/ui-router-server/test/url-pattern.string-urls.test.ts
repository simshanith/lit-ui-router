import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { servicesPlugin, UIRouter } from '@uirouter/core';
import type { ParamType, RawParams, StateRule } from '@uirouter/core';

import { serverLocationPlugin } from '../src/location.ts';
import { compileRoutes, formatRoute, matchRoute } from '../src/redirects.ts';
import type { RouteDeclaration } from '../src/redirects.ts';
import { urlPatternPlugin } from '../src/url-pattern-client.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';

// How urlPattern() urls compare with UI-Router's string urls, as the README's
// "Differences from string urls" states.

// A plain group and a regexp group in each syntax.
const table = (): RouteDeclaration[] => [
  { name: 'stringPlain', url: '/sp/:v' },
  { name: 'stringRegexp', url: '/sr/{v:.*}' },
  { name: 'patternPlain', url: urlPattern('/pp/:v') },
  { name: 'patternRegexp', url: urlPattern('/pr/:v(.*)') },
];

const prefixes = {
  stringPlain: '/sp/',
  stringRegexp: '/sr/',
  patternPlain: '/pp/',
  patternRegexp: '/pr/',
} as const;

const values = ['/', '~', '%', ' ', '?', '#', '+', 'é', 'a/b~c'] as const;

interface Options {
  // As @uirouter/angularjs: $location hands core a decoded path, and its path type writes '/' as ~2F.
  readonly angularjs?: boolean;
}

const routerFor = ({ angularjs = false }: Options = {}): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(serverLocationPlugin);

  if (angularjs) {
    const { config } = router.urlService;
    config._decodeParams = false;
    // SAFETY: core types its type registry's getter as any; 'path' is a built-in ParamType.
    const pathType = config.type('path') as ParamType;
    // Ng1LocationServices.monkeyPatchPathParameterType.
    pathType.encode = (value: string) =>
      value.replace(/~|\//g, (m) => (m === '~' ? '~~' : '~2F'));
    pathType.decode = (value: string) =>
      value.replace(/~~|~2F/g, (m) => (m === '~~' ? '~' : '/'));
  }

  router.plugin(urlPatternPlugin);
  router.stateService.defaultErrorHandler(() => {});
  table().forEach((state) => router.stateRegistry.register(state));

  return router;
};

// The client router's own patched path type, handed to the server compiler.
const angularjsTypes = () => ({
  // SAFETY: core types its type registry's getter as any; 'path' is a built-in ParamType.
  path: routerFor({ angularjs: true }).urlService.config.type(
    'path',
  ) as ParamType,
});

// The server keeps decodeParams on: adapters hand it the raw, percent-encoded pathname.
const routesFor = (types?: Record<string, ParamType>) =>
  compileRoutes(
    table(),
    { strict: true, types },
    { urlPattern: urlPatternCompiler },
  );

const coreMatch = (
  router: UIRouter,
  path: string,
): { state: string; params: RawParams } | null => {
  const matched = router.urlService.match({ path, search: {}, hash: '' });

  if (!matched) return null;
  // SAFETY: every rule in this router is a state's url rule.
  const { state } = matched.rule as StateRule;

  // SAFETY: a state rule's match is its matcher's RawParams.
  return { state: state.name, params: matched.match as RawParams };
};

// $location.path() decodes each segment.
const decodedPath = (href: string): string =>
  href.split('/').map(decodeURIComponent).join('/');

// SAFETY: Object.keys of a literal object lists exactly its keys.
const names = Object.keys(prefixes) as (keyof typeof prefixes)[];

describe('urlPattern urls beside string urls', () => {
  it('encode a param value as string urls do, in href and formatRoute, and match it back', () => {
    const router = routerFor();
    const routes = routesFor();

    for (const name of names)
      for (const v of values) {
        const href = `${prefixes[name]}${encodeURIComponent(v)}`;
        const route = routes.find((each) => each.name === name)!;
        const where = `${name} ${JSON.stringify(v)}`;
        assert.equal(router.stateService.href(name, { v }), href, where);
        assert.equal(formatRoute(route, { v }), href, where);
        assert.deepEqual(
          coreMatch(router, href),
          { state: name, params: { v } },
          where,
        );
        assert.deepEqual(
          matchRoute(routes, href),
          { state: name, params: { v } },
          where,
        );
      }
  });

  it("under @uirouter/angularjs, write '/' as ~2F and '~' as ~~ in both syntaxes", () => {
    const router = routerFor({ angularjs: true });

    for (const name of names)
      for (const v of values) {
        const spelled = v.replace(/~|\//g, (m) => (m === '~' ? '~~' : '~2F'));
        const href = `${prefixes[name]}${encodeURIComponent(spelled)}`;
        const where = `${name} ${JSON.stringify(v)}`;
        assert.equal(router.stateService.href(name, { v }), href, where);
        assert.deepEqual(
          coreMatch(router, decodedPath(href)),
          { state: name, params: { v } },
          where,
        );
      }
  });

  it("under @uirouter/angularjs without its path type, formatRoute writes '/' as %2F in both syntaxes", () => {
    const routes = routesFor();

    for (const name of names) {
      const route = routes.find((each) => each.name === name)!;
      assert.equal(
        formatRoute(route, { v: 'a/b~c' }),
        `${prefixes[name]}a%2Fb~c`,
        name,
      );
    }
  });

  it('under @uirouter/angularjs with its path type, formatRoute builds the href the client builds', () => {
    const router = routerFor({ angularjs: true });
    const routes = routesFor(angularjsTypes());

    for (const name of names)
      for (const v of values) {
        const route = routes.find((each) => each.name === name)!;
        const where = `${name} ${JSON.stringify(v)}`;
        assert.equal(
          formatRoute(route, { v }),
          router.stateService.href(name, { v }),
          where,
        );
      }
  });

  it("under @uirouter/angularjs with its path type, matchRoute reads the client's href back, '~2F', '~~' and percent-escapes alike", () => {
    const router = routerFor({ angularjs: true });
    const routes = routesFor(angularjsTypes());

    for (const name of names)
      for (const v of values) {
        const href = router.stateService.href(name, { v });
        const where = `${name} ${JSON.stringify(v)} ${href}`;
        assert.deepEqual(
          matchRoute(routes, href),
          { state: name, params: { v } },
          where,
        );
      }
  });

  it('honor a declared raw as core does, in path and query, in both syntaxes', () => {
    const rawConfig = new UIRouter().urlService.config;

    // SAFETY: core types its type registry's getter as any; 'string' is a built-in ParamType.
    const string = rawConfig.type('string') as ParamType;

    rawConfig.type('raw', {
      encode: (value: string) => value,
      decode: (value: string) => value,
      is: (value: string) => string.is(value),
      equals: (a: string, b: string) => a === b,
      pattern: string.pattern,
      raw: true,
    });

    // SAFETY: as above; 'raw' is registered just now.
    const rawType = rawConfig.type('raw') as ParamType;

    const declarations = {
      rawOnString: { v: { type: 'string', raw: true } },
      encodedOnRaw: { v: { type: rawType, raw: false } },
    };

    const raws = (): RouteDeclaration[] =>
      Object.entries(declarations).flatMap(([name, params]) => [
        { name: `${name}StringPath`, url: `/${name}/sp/:v`, params },
        { name: `${name}StringQuery`, url: `/${name}/sq?v`, params },
        {
          name: `${name}PatternPath`,
          url: urlPattern(`/${name}/pp/:v`),
          params,
        },
        {
          name: `${name}PatternQuery`,
          url: urlPattern(`/${name}/pq`, { query: ['v'] }),
          params,
        },
      ]);

    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(serverLocationPlugin);
    router.plugin(urlPatternPlugin);
    raws().forEach((state) => router.stateRegistry.register(state));

    const routes = compileRoutes(
      raws(),
      { strict: true },
      { urlPattern: urlPatternCompiler },
    );

    for (const route of routes)
      for (const v of ['a b', 'é', 'x+y']) {
        const where = `${route.name} ${JSON.stringify(v)}`;
        const href = router.stateService.href(route.name, { v });
        assert.notEqual(href, null, where);
        assert.equal(formatRoute(route, { v }), href, where);
      }
  });

  it('match an empty segment only in a string url, and format an empty value only there', () => {
    const empty = (): RouteDeclaration[] => [
      { name: 'string', url: '/s/{pkg}/latest' },
      { name: 'pattern', url: urlPattern('/p/:pkg/latest') },
    ];

    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(serverLocationPlugin);
    router.plugin(urlPatternPlugin);
    empty().forEach((state) => router.stateRegistry.register(state));

    const routes = compileRoutes(
      empty(),
      { strict: true },
      { urlPattern: urlPatternCompiler },
    );

    const route = (name: string) => routes.find((each) => each.name === name)!;

    assert.equal(router.stateService.href('string', { pkg: '' }), '/s//latest');
    assert.equal(formatRoute(route('string'), { pkg: '' }), '/s//latest');
    assert.deepEqual(coreMatch(router, '/s//latest'), {
      state: 'string',
      params: { pkg: '' },
    });
    assert.deepEqual(matchRoute(routes, '/s//latest'), {
      state: 'string',
      params: { pkg: '' },
    });

    assert.equal(router.stateService.href('pattern', { pkg: '' }), null);
    assert.equal(formatRoute(route('pattern'), { pkg: '' }), null);
    assert.equal(coreMatch(router, '/p//latest'), null);
    assert.equal(matchRoute(routes, '/p//latest'), null);
  });
});
