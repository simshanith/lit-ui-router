import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ParamType } from '@uirouter/core';
import type { StateDeclaration, StateRule, UIRouter } from '@uirouter/core';
import { coreRouter } from '@tools/router-oracle/core-router';

import { createFetchHandler } from '../src/fetch.ts';
import { createServerRouter } from '../src/index.ts';
import type { MountConfig, SimulateLoader } from '../src/index.ts';
import { compileRoutes, formatRoute, matchRoute } from '../src/redirects.ts';
import type { RouteDeclaration } from '../src/redirects.ts';
import { compileRouteTrie } from '../src/route-trie.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import type { UrlMatcherCompilerConfig } from '../src/url-matcher.ts';
import { urlPatternPlugin } from '../src/url-pattern-client.ts';
import type { UrlPatternRouter } from '../src/url-pattern-client.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';
import { createRuntimeServerRouter } from './router-kind.ts';

// #3071: a typed group matches what the same declaration on a string url matches, with @uirouter/core as the oracle.

// Reads as core's definition and as an entry of the server's `types`.
const customType = (
  name: string,
  pattern: RegExp,
  is: (value: string) => boolean = () => true,
) => ({
  name,
  pattern,
  encode: (value: string) => value,
  decode: (value: string) => value,
  is,
  equals: (a: string, b: string) => a === b,
});

const TYPES = {
  hex: customType('hex', /[a-f0-9]{8}/),
  hexAnyCase: customType('hexAnyCase', /[a-f0-9]{8}/i),
  either: customType('either', /new|edit/),
  // Its flag passes param validation in either case, so only the group's own test decides.
  cased: customType('cased', /new/i),
  anchored: customType('anchored', /^[a-z]+$/),
  capturing: customType('capturing', /(\d+)px/),
  even: customType('even', /\d+/, (value) => Number(value) % 2 === 0),
  // Patterns of decoded characters, beside one of the text a url holds.
  spaced: customType('spaced', /[a-z ]+/),
  spacedInUrl: customType('spacedInUrl', /(?:[a-z]|%20)+/),
  spacedInBoth: customType('spacedInBoth', /(?:[a-z ]|%20)+/),
  email: customType('email', /[^@]+@[^@]+/),
  accented: customType('accented', /[à-ÿ]+/),
} as const;

// The target has no `v` literal; its source is a syntax error without the flag.
const FLAGGED = new RegExp(String.raw`[\p{L}--[a-z]]+`, 'v');

type Url = (pathname: string) => string;

const asString: Url = (pathname) => pathname;

const asPattern: Url = (pathname) => urlPattern(pathname);

interface Match {
  readonly state: string;
  readonly params: object;
}

type Table = (url: Url) => (StateDeclaration & RouteDeclaration)[];

const single =
  (type: string | ParamType): Table =>
  (url) => [{ name: 'typed', url: url('/x/:v'), params: { v: { type } } }];

const runtimeRouter = (): UIRouter =>
  // SAFETY: the specs call only members both routers have.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
  createRuntimeServerRouter() as unknown as UIRouter;

const clients = {
  '@uirouter/core': () => coreRouter(true),
  'ui-router-runtime': runtimeRouter,
} as const;

type Types = Readonly<Record<string, ReturnType<typeof customType>>>;

interface ClientOptions {
  readonly types?: Types;
  readonly ignoreCase?: boolean;
  readonly decodeParams?: boolean;
}

const register = (
  router: UIRouter,
  table: StateDeclaration[],
  { ignoreCase = false, decodeParams = true, types = TYPES }: ClientOptions,
): void => {
  const { config } = router.urlService;
  config.caseInsensitive(ignoreCase);
  config._decodeParams = decodeParams;

  for (const type of Object.values(types)) config.type(type.name, { ...type });
  router.plugin(urlPatternPlugin);
  table.forEach((state) => router.stateRegistry.register(state));
};

const clientMatch = (
  router: UIRouter,
  table: StateDeclaration[],
  path: string,
  options: ClientOptions = {},
): Match | null => {
  register(router, table, options);

  const matched = router.urlService.match({ path, search: {}, hash: '' });

  // SAFETY: every rule in this router is a state's url rule, whose match is its matcher's params.
  return matched
    ? {
        state: (matched.rule as StateRule).state.name,
        params: { ...(matched.match as object) },
      }
    : null;
};

const oracle = (
  table: Table,
  path: string,
  options?: ClientOptions,
): Match | null =>
  clientMatch(coreRouter(true), table(asString), path, options);

const matcherMatch = (
  table: Table,
  path: string,
  config: UrlMatcherCompilerConfig = {},
): Match | null =>
  matchRoute(
    compileRoutes(
      table(asPattern),
      { types: TYPES, ...config },
      { urlPattern: urlPatternCompiler },
    ),
    path,
  );

const simulates = {
  '@uirouter/core': () => import('../src/strategies-simulate.ts'),
  'ui-router-runtime': () =>
    Promise.resolve({
      simulateStrategy: createSimulateStrategy(createRuntimeServerRouter),
    }),
} as const satisfies Record<string, SimulateLoader>;

const statusOf = async (
  mount: MountConfig,
  path: string,
  simulate?: SimulateLoader,
): Promise<number | undefined> => {
  const handler = createFetchHandler(
    createServerRouter({
      mounts: { '/': { urlPattern: urlPatternCompiler, ...mount } },
      simulate,
    }),
    { serveShell: () => new Response('shell') },
  );

  const response = await handler(
    new Request(`http://localhost${path}`, {
      headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' },
    }),
  );

  return response?.status;
};

interface Row {
  readonly type: string;
  readonly matches: readonly string[];
  readonly refuses: readonly string[];
}

const BUILT_IN: readonly Row[] = [
  {
    type: 'int',
    matches: ['3', '-3'],
    refuses: ['3.5', '3abc', '%33', 'abc'],
  },
  { type: 'bool', matches: ['1', '0'], refuses: ['2', 'yes', 'TRUE'] },
  {
    type: 'date',
    matches: ['2026-12-23'],
    refuses: ['x2026-12-23y', '2026-13-45', 'notadate'],
  },
  { type: 'string', matches: ['a', 'a%2Fb'], refuses: [] },
];

const CUSTOM: readonly Row[] = [
  { type: 'hex', matches: ['deadbeef'], refuses: ['deadbeef99', 'nothex'] },
  {
    type: 'hexAnyCase',
    matches: ['deadbeef'],
    refuses: ['DEADBEEF', 'deadbeef99'],
  },
  { type: 'either', matches: ['new', 'edit'], refuses: ['newer', 'reedit'] },
  // The pattern matches '3', and the type's own `is` refuses it.
  { type: 'even', matches: ['4'], refuses: ['3', '4x'] },
  { type: 'spaced', matches: ['ab'], refuses: ['a%20b'] },
  { type: 'spacedInUrl', matches: ['ab', 'a%20b'], refuses: ['a%40b'] },
  { type: 'email', matches: [], refuses: ['a%40b.c'] },
  { type: 'accented', matches: [], refuses: ['%C3%A9'] },
];

const forEachInput = (
  rows: readonly Row[],
  run: (type: string, text: string, matches: boolean) => void,
): void => {
  for (const { type, matches, refuses } of rows) {
    for (const text of matches) run(type, text, true);

    for (const text of refuses) run(type, text, false);
  }
};

describe("a typed urlPattern() group applies its type's whole pattern, as a string url does", () => {
  forEachInput([...BUILT_IN, ...CUSTOM], (type, text, matches) => {
    const path = `/x/${text}`;
    const table = single(type);

    it(`${matches ? 'matches' : 'refuses'} '${text}' as ${type} in both plugins and a matcher mount`, async () => {
      const expected = oracle(table, path);
      assert.equal(expected !== null, matches);

      for (const [name, create] of Object.entries(clients))
        assert.deepEqual(
          clientMatch(create(), table(asPattern), path),
          expected,
          name,
        );
      assert.deepEqual(matcherMatch(table, path), expected);
      assert.equal(
        await statusOf(
          {
            routes: table(asPattern),
            strategy: 'matcher',
            config: { types: TYPES },
          },
          path,
        ),
        matches ? 200 : 404,
      );
    });
  });

  // A simulate mount takes no custom types.
  forEachInput(BUILT_IN, (type, text, matches) => {
    for (const [name, simulate] of Object.entries(simulates))
      it(`answers ${matches ? 200 : 404} for '${text}' as ${type} from a simulate mount on ${name}`, async () => {
        assert.equal(
          await statusOf(
            { routes: single(type)(asPattern), strategy: 'simulate' },
            `/x/${text}`,
            simulate,
          ),
          matches ? 200 : 404,
        );
      });
  });

  const intBeforeSlug: Table = (url) => [
    { name: 'byId', url: url('/x/:id'), params: { id: { type: 'int' } } },
    { name: 'bySlug', url: url('/x/:slug') },
  ];

  it('leaves a path the type refuses to a later state', async () => {
    for (const [path, expected] of [
      ['/x/3', { state: 'byId', params: { id: 3 } }],
      [
        '/x/3-body-problem',
        { state: 'bySlug', params: { slug: '3-body-problem' } },
      ],
    ] as const) {
      assert.deepEqual(oracle(intBeforeSlug, path), expected);

      for (const [name, create] of Object.entries(clients))
        assert.deepEqual(
          clientMatch(create(), intBeforeSlug(asPattern), path),
          expected,
          name,
        );
      assert.deepEqual(matcherMatch(intBeforeSlug, path), expected);

      for (const [name, simulate] of Object.entries(simulates)) {
        const entered: string[] = [];

        const setup: MountConfig['setup'] = ({ transitionService }) => {
          transitionService.onSuccess({}, (transition) => {
            entered.push(transition.to().name!);
          });
        };

        await statusOf(
          { routes: intBeforeSlug(asPattern), strategy: 'simulate', setup },
          path,
          simulate,
        );
        assert.deepEqual(entered, [expected.state], name);
      }
    }
  });

  const nested: Table = (url) => [
    { name: 'p', url: url('/x/:v'), params: { v: { type: 'int' } } },
    { name: 'p.c', url: url('/c/:w'), params: { w: { type: 'hex' } } },
  ];

  it("applies a parent's type and the child's own", () => {
    for (const [path, matches] of [
      ['/x/3/c/deadbeef', true],
      ['/x/3.5/c/deadbeef', false],
      ['/x/3/c/deadbeef99', false],
    ] as const) {
      const expected = oracle(nested, path);
      assert.equal(expected !== null, matches, path);

      for (const create of Object.values(clients))
        assert.deepEqual(
          clientMatch(create(), nested(asPattern), path),
          expected,
          path,
        );
      assert.deepEqual(matcherMatch(nested, path), expected, path);
    }
  });

  it("ignores case only when the matcher does, never for the type's own i flag", () => {
    const table: Table = (url) => [
      { name: 'typed', url: url('/x/:v'), params: { v: { type: 'cased' } } },
    ];

    for (const [ignoreCase, matches] of [
      [false, false],
      [true, true],
    ] as const) {
      const options = { ignoreCase };
      const expected = oracle(table, '/x/NEW', options);
      assert.equal(expected !== null, matches);

      for (const create of Object.values(clients))
        assert.deepEqual(
          clientMatch(create(), table(asPattern), '/x/NEW', options),
          expected,
        );
      assert.deepEqual(
        matcherMatch(table, '/x/NEW', { caseInsensitive: ignoreCase }),
        expected,
      );
    }
  });

  it('tests the decoded text when the url config decodes no params', () => {
    for (const path of ['/x/3', '/x/3.5'])
      for (const create of Object.values(clients))
        assert.deepEqual(
          clientMatch(create(), single('int')(asPattern), path, {
            decodeParams: false,
          }),
          oracle(single('int'), path, { decodeParams: false }),
          path,
        );
  });

  it("tests percent-encoded text, so href() can build a url its type's pattern refuses", () => {
    for (const [type, v, href, matches] of [
      ['spaced', 'a b', '/x/a%20b', false],
      ['spacedInUrl', 'a b', '/x/a%20b', true],
      ['email', 'a@b.c', '/x/a%40b.c', false],
      ['accented', 'é', '/x/%C3%A9', false],
    ] as const) {
      const table = single(type);

      const [route] = compileRoutes(
        table(asPattern),
        { types: TYPES },
        { urlPattern: urlPatternCompiler },
      );

      assert.equal(formatRoute(route, { v }), href);

      for (const [create, url] of [
        [clients['@uirouter/core'], asString],
        [clients['@uirouter/core'], asPattern],
        [clients['ui-router-runtime'], asPattern],
      ] as const) {
        const router = create();
        register(router, table(url), {});
        assert.equal(router.stateService.href('typed', { v }), href);
        assert.equal(
          Boolean(
            router.urlService.match({ path: href, search: {}, hash: '' }),
          ),
          matches,
          type,
        );
      }
    }
  });

  it('needs a pattern of both forms for a type shared by a server and a client that decodes no params', () => {
    const decoded = { decodeParams: false };

    for (const [type, onClient] of [
      ['spacedInUrl', false],
      ['spacedInBoth', true],
    ] as const) {
      const table = single(type);
      const expected = { state: 'typed', params: { v: 'a b' } };
      assert.deepEqual(matcherMatch(table, '/x/a%20b'), expected);
      assert.deepEqual(
        oracle(table, '/x/a b', decoded),
        onClient ? expected : null,
        type,
      );

      for (const create of Object.values(clients))
        assert.deepEqual(
          clientMatch(create(), table(asPattern), '/x/a b', decoded),
          onClient ? expected : null,
          type,
        );
    }
  });

  it("applies a replaced path type's pattern to a group, declared 'path' or not", () => {
    const types = { path: customType('path', /[a-z]+/) };

    const undeclared: Table = (url) => [{ name: 'typed', url: url('/x/:v') }];

    for (const table of [undeclared, single('path')])
      for (const [path, matches] of [
        ['/x/ab', true],
        ['/x/ab1', false],
      ] as const) {
        const expected = oracle(table, path, { types });
        assert.equal(expected !== null, matches, path);

        for (const create of Object.values(clients))
          assert.deepEqual(
            clientMatch(create(), table(asPattern), path, { types }),
            expected,
            path,
          );
        assert.deepEqual(matcherMatch(table, path, { types }), expected, path);

        const [route] = compileRoutes(
          table(asPattern),
          { types },
          { urlPattern: urlPatternCompiler },
        );

        assert.deepEqual(compileRouteTrie([route]).match(path), expected, path);
      }
  });

  it("names the state or route when a type's pattern is no regexp without its flags", () => {
    const types = { flagged: customType('flagged', FLAGGED) };
    const table = single('flagged');

    for (const create of Object.values(clients))
      assert.throws(() => {
        register(create(), table(asPattern), { types });
      }, /^Error: State 'typed': Invalid regular expression/);
    assert.throws(
      () => matcherMatch(table, '/x/é', { types }),
      (error: Error) => {
        assert.match(
          error.message,
          /^Route 'typed': Invalid regular expression/,
        );
        assert.ok(error.cause instanceof SyntaxError);

        return true;
      },
    );
    assert.throws(
      () => oracle(table, '/x/é', { types }),
      /Invalid regular expression/,
    );
  });

  it('matches a type whose pattern has a capture group, which throws in a string url', () => {
    const table = single('capturing');
    const expected = { state: 'typed', params: { v: '12px' } };
    assert.throws(
      () => oracle(table, '/x/12px'),
      /Unbalanced capture group in route '\/x\/:v'/,
    );

    for (const create of Object.values(clients)) {
      assert.deepEqual(
        clientMatch(create(), table(asPattern), '/x/12px'),
        expected,
      );
      assert.equal(clientMatch(create(), table(asPattern), '/x/12pxy'), null);
    }

    assert.deepEqual(matcherMatch(table, '/x/12px'), expected);
    assert.equal(matcherMatch(table, '/x/12pxy'), null);
  });

  it("matches a type whose every alternative starts with '^', which a string url never does", () => {
    const table = single('anchored');
    const expected = { state: 'typed', params: { v: 'abc' } };
    assert.equal(oracle(table, '/x/abc'), null);

    for (const create of Object.values(clients)) {
      assert.deepEqual(
        clientMatch(create(), table(asPattern), '/x/abc'),
        expected,
      );
      assert.equal(clientMatch(create(), table(asPattern), '/x/ab1'), null);
    }

    assert.deepEqual(matcherMatch(table, '/x/abc'), expected);
    assert.equal(matcherMatch(table, '/x/ab1'), null);
  });
});

// A deliberate difference from core, whose string urls refuse both words.
describe("a urlPattern() group of the built-in bool type takes 'true' and 'false'", () => {
  const table = single('bool');

  const words = [
    ['true', true],
    ['false', false],
  ] as const;

  for (const [text, v] of words) {
    const path = `/x/${text}`;
    const expected = { state: 'typed', params: { v } };

    it(`reads '${text}' as ${v} in both plugins, a matcher mount and the trie`, async () => {
      assert.equal(oracle(table, path), null);

      for (const [name, create] of Object.entries(clients))
        for (const decodeParams of [true, false])
          assert.deepEqual(
            clientMatch(create(), table(asPattern), path, { decodeParams }),
            expected,
            name,
          );
      assert.deepEqual(matcherMatch(table, path), expected);

      const routes = compileRoutes(
        table(asPattern),
        {},
        { urlPattern: urlPatternCompiler },
      );

      assert.deepEqual(compileRouteTrie(routes).match(path), expected);
      assert.equal(
        await statusOf({ routes: table(asPattern), strategy: 'matcher' }, path),
        200,
      );
    });

    it(`answers 200 for '${text}' from both simulate mounts, and enters the state with ${v} on the runtime`, async () => {
      for (const [name, simulate] of Object.entries(simulates)) {
        const entered: unknown[] = [];

        const setup: MountConfig['setup'] = ({ transitionService }) => {
          transitionService.onSuccess({}, (transition) => {
            entered.push(transition.params().v);
          });
        };

        assert.equal(
          await statusOf(
            { routes: table(asPattern), strategy: 'simulate', setup },
            path,
            simulate,
          ),
          200,
          name,
        );
        // #3009: a bool url has no href on core, so its first load enters no state, '/x/1' included.
        assert.deepEqual(entered, name === '@uirouter/core' ? [] : [v], name);
      }
    });

    it(
      `enters the state from '${text}', and writes its href as before`,
      { timeout: 5000 },
      async () => {
        for (const [name, create] of Object.entries(clients)) {
          const router = create();
          register(
            router,
            [{ name: 'home', url: '/home' }, ...table(asPattern)],
            {},
          );
          const { globals, stateRegistry, stateService, urlService } = router;
          await stateService.go('home');

          const entered = new Promise<void>((resolve) => {
            router.transitionService.onSuccess({ to: 'typed' }, () => {
              resolve();
            });
          });

          // A url that matches nothing enters no state, so the wait below would never end.
          assert.ok(urlService.match({ path, search: {}, hash: '' }), name);
          urlService.url(path);
          urlService.sync();
          await entered;
          assert.equal(globals.params.v, v, name);
          assert.equal(urlService.url(), path, name);
          assert.equal(
            stateRegistry.get('typed').$$state!().url.validates({ v }),
            true,
            name,
          );
          // #3009: core's bool encodes to a number, which has no href.
          assert.equal(
            stateService.href('typed', { v }),
            name === '@uirouter/core' ? null : `/x/${Number(v)}`,
            name,
          );
        }

        const [route] = compileRoutes(
          table(asPattern),
          {},
          { urlPattern: urlPatternCompiler },
        );

        assert.equal(formatRoute(route, { v }), `/x/${Number(v)}`);
      },
    );
  }

  it('takes the exact words alone, even when the matcher ignores case', () => {
    for (const path of ['/x/TRUE', '/x/False']) {
      const options = { ignoreCase: true };
      assert.equal(oracle(table, path, options), null);

      for (const create of Object.values(clients))
        assert.equal(
          clientMatch(create(), table(asPattern), path, options),
          null,
        );
      assert.equal(matcherMatch(table, path, { caseInsensitive: true }), null);
    }
  });

  it('leaves a bool customised in place on core to its own pattern and decode', () => {
    for (const [pattern, truthy, falsy] of [
      [/true|false/, 'true', 'false'],
      [/yes|no|1/, 'yes', 'no'],
    ] as const) {
      const customised = (): UIRouter => {
        const router = coreRouter(true);
        Object.assign(router.urlService.config.type('bool'), {
          pattern,
          encode: (value: boolean) => (value ? truthy : falsy),
          decode: (value: string) => value === truthy,
        });

        return router;
      };

      for (const text of ['1', '0', 'yes', 'no', 'true', 'false']) {
        const path = `/x/${text}`;
        const expected = clientMatch(customised(), table(asString), path);
        assert.deepEqual(
          clientMatch(customised(), table(asPattern), path),
          expected,
          `${pattern.source} ${path}`,
        );
        assert.equal(expected !== null, pattern.test(text), path);
      }
    }
  });

  it('leaves a frozen inline type named bool on the runtime to its own pattern and decode', () => {
    for (const pattern of [/true|false/, /0|1/]) {
      const inline = single(
        Object.freeze(new ParamType(customType('bool', pattern))),
      );

      for (const text of ['1', '0', 'true', 'false'])
        assert.deepEqual(
          clientMatch(runtimeRouter(), inline(asPattern), `/x/${text}`),
          pattern.test(text) ? { state: 'typed', params: { v: text } } : null,
          `${pattern.source} ${text}`,
        );
    }
  });

  it('finds no built-in bool on a router whose url config has no type(), and refuses the words there', () => {
    for (const [name, create] of Object.entries(clients)) {
      const router = create();
      const { config } = router.urlService;

      // The members UrlPatternRouter lists, and no others.
      const wrapper: UrlPatternRouter = {
        stateRegistry: router.stateRegistry,
        // oxlint-disable-next-line typescript/no-deprecated -- the plugin reads paramFactory, which core has nowhere else
        urlMatcherFactory: router.urlMatcherFactory,
        urlService: {
          config: {
            strictMode: () => config.strictMode(),
            caseInsensitive: () => config.caseInsensitive(),
          },
        },
      };

      urlPatternPlugin(wrapper);
      router.stateRegistry.register({
        name: 'planet',
        url: urlPattern('/planets/:position'),
        params: { position: { type: 'int' } },
      });
      table(asPattern).forEach((state) => router.stateRegistry.register(state));

      for (const [path, params] of [
        ['/planets/3', { position: 3 }],
        ['/planets/3.5', null],
        ['/x/1', { v: true }],
        ['/x/0', { v: false }],
        ['/x/true', null],
        ['/x/false', null],
      ] as const) {
        const matched = router.urlService.match({ path, search: {}, hash: '' });
        assert.deepEqual(
          matched && { ...matched.match },
          params,
          `${name} ${path}`,
        );
      }
    }
  });

  const ownBools = {
    'another pattern': customType('bool', /yes|no|1/),
    // The built-in pattern and name: only the type's identity tells them apart.
    "the built-in's pattern": customType('bool', /0|1/),
  };

  for (const [label, bool] of Object.entries(ownBools))
    it(`leaves a bool the app replaces, with ${label}, to its own pattern and decode`, async () => {
      const inline = single(new ParamType({ ...bool }));

      for (const text of ['1', '0', 'yes', 'true', 'false']) {
        const path = `/x/${text}`;
        const types = { bool };
        const expected = oracle(table, path, { types });
        assert.equal(expected !== null, bool.pattern.test(text), path);

        for (const create of Object.values(clients)) {
          assert.deepEqual(
            clientMatch(create(), table(asPattern), path, { types }),
            expected,
            path,
          );
          assert.deepEqual(
            clientMatch(create(), inline(asPattern), path),
            expected,
            path,
          );
        }

        assert.deepEqual(matcherMatch(table, path, { types }), expected, path);

        // A simulate mount takes its own type inline alone.
        for (const simulate of Object.values(simulates))
          assert.equal(
            await statusOf(
              { routes: inline(asPattern), strategy: 'simulate' },
              path,
              simulate,
            ),
            expected ? 200 : 404,
            path,
          );
      }
    });
});

// What the README's "Differences from string urls" leaves to URLPattern.
describe("a urlPattern() group keeps the engine's own segment match", () => {
  const spanning: Table = (url) => [
    { name: 's', url: url('/x/:v'), params: { v: { type: 'string' } } },
  ];

  const dated: Table = (url) => [
    {
      name: 's',
      url: url('/x/:date-:slug'),
      params: { date: { type: 'date' } },
    },
  ];

  const everyMatch = (table: Table, path: string): (Match | null)[] => [
    ...Object.values(clients).map((create) =>
      clientMatch(create(), table(asPattern), path),
    ),
    matcherMatch(table, path),
  ];

  it("doesn't span a '/' for type 'string', and splits ':date-:slug' at the first hyphen", () => {
    assert.deepEqual(oracle(spanning, '/x/a/b'), {
      state: 's',
      params: { v: 'a/b' },
    });

    for (const match of everyMatch(spanning, '/x/a/b'))
      assert.equal(match, null);

    for (const match of everyMatch(dated, '/x/2026-12-23-hello'))
      assert.equal(match, null);
  });

  it('matches a regexp group whole, and leaves its value a string', () => {
    const table =
      (pathname: string): Table =>
      (url) => [{ name: 's', url: url(pathname) }];

    for (const [pathname, path, params] of [
      ['/x/:v(-?\\d+)', '/x/-3', { v: '-3' }],
      ['/x/:v(-?\\d+)', '/x/3.5', null],
      ['/x/:v(.*)', '/x/a/b', { v: 'a/b' }],
      [
        '/x/:date(\\d{4}-\\d{2}-\\d{2})-:slug',
        '/x/2026-12-23-hello',
        { date: '2026-12-23', slug: 'hello' },
      ],
    ] as const)
      for (const match of everyMatch(table(pathname), path))
        assert.deepEqual(match, params && { state: 's', params }, pathname);
  });
});
