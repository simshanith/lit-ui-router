import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  services,
  servicesPlugin,
  UIRouter,
  UrlMatcher as CoreUrlMatcher,
} from '@uirouter/core';
import type {
  ParamType,
  ParamTypeDefinition,
  RawParams,
  UrlMatcherCompileConfig,
} from '@uirouter/core';

import { html5MemoryLocationPlugin } from '@tools/router-oracle/core-router';

import { compileRedirects } from '../src/redirects.ts';
import type { RouteDeclaration } from '../src/redirects.ts';
import {
  compare,
  exec,
  format,
  urlMatcherFactory,
} from '../src/url-matcher.ts';
import type {
  ParamDeclaration,
  ParamTypes,
  UrlMatcherCompileOptions,
} from '../src/url-matcher.ts';

// The divergence guard for the standalone extraction: every pattern/url pair
// runs through BOTH matchers and must produce identical verdicts and
// identical extracted params. If upstream semantics move, this suite is what
// notices.

// Core-side only: core routes static param defaults through services.$injector
// (params/param.ts) and throws without one. The standalone matcher is the
// control group — it never touches an injector.
// SAFETY: core's static param defaults reach the injector only through invoke().
services.$injector = {
  invoke: <T>(fn: () => T): T => fn(),
} as typeof services.$injector;

// eslint-disable-next-line typescript/no-deprecated -- the control group needs core's factory itself, not the urlService facade
const { urlMatcherFactory: coreFactory } = new UIRouter();

const { compile } = urlMatcherFactory();

const coreCompile = (
  pattern: string,
  options: UrlMatcherCompileOptions = {},
  factory = coreFactory,
) => {
  const config: UrlMatcherCompileConfig = {};

  if (options.strict !== undefined) config.strict = options.strict;

  if (options.caseInsensitive !== undefined)
    config.caseInsensitive = options.caseInsensitive;

  if (options.params !== undefined) config.state = { params: options.params };

  return factory.compile(pattern, config);
};

interface DifferentialCase {
  pattern: string;
  options?: UrlMatcherCompileOptions;
  urls: string[];
}

// A nested-app pattern set (the sample apps' route shapes, kept as
// self-contained fixtures — the app-level parity leg against the live
// routeSegments lives in sample-app-routes' routes.test.ts). Every pattern
// must agree with core on the full url set, matches and rejections alike.
const appPatterns = [
  '/welcome',
  '/home',
  '/login',
  '/contacts',
  '/contacts/:contactId',
  '/contacts/:contactId/edit',
  '/contacts/new',
  '/mymessages',
  '/mymessages/compose',
  '/mymessages/:folderId',
  '/mymessages/:folderId/:messageId',
  '/prefs',
];

const appProbes = [
  '',
  '/',
  '/welcome',
  '/welcome/',
  '/Welcome',
  '/welcomeextra',
  '/home',
  '/login',
  '/prefs',
  '/contacts',
  '/contacts/',
  '/contacts/3',
  '/contacts/3/edit',
  '/contacts/3/edit/extra',
  '/contacts/new',
  '/contacts/b%20ob',
  '/mymessages',
  '/mymessages/compose',
  '/mymessages/inbox',
  '/mymessages/inbox/5',
  '/mymessages/inbox/5/extra',
  '/definitely-not-a-route',
];

const appCases: DifferentialCase[] = appPatterns.map((pattern) => ({
  pattern,
  urls: appProbes,
}));

const featureCases: DifferentialCase[] = [
  // Static segments and trailing-slash strictness
  {
    pattern: '/hello',
    urls: ['/hello', '/hello/', '/HELLO', '/hello/x', 'hello', '/hell'],
  },
  { pattern: '/hello/', urls: ['/hello', '/hello/', '/hello//'] },
  { pattern: '/a/b/c', urls: ['/a/b/c', '/a/b', '/a/b/c/'] },
  { pattern: '', urls: ['', '/'] },
  { pattern: '/', urls: ['', '/', '//'] },
  {
    pattern: '/hello',
    options: { strict: false },
    urls: ['/hello', '/hello/', '/hello//'],
  },
  {
    pattern: '/hello/',
    options: { strict: false },
    urls: ['/hello', '/hello/', '/hello//'],
  },
  // Case sensitivity
  {
    pattern: '/hello',
    options: { caseInsensitive: true },
    urls: ['/HeLLo', '/hello', '/hell'],
  },
  {
    pattern: '/greet/:name',
    options: { caseInsensitive: true },
    urls: ['/GREET/Bob', '/greet/BOB'],
  },
  // Path params: colon and curly forms
  {
    pattern: '/user/:id',
    urls: [
      '/user/bob',
      '/user/',
      '/user',
      '/user/b%20ob',
      '/user/b.b-c_d',
      '/user/%E6%97%A5%E6%9C%AC',
      '/user/日本',
      '/user/bob/extra',
      '/user/bob%2Fdetails',
    ],
  },
  { pattern: '/user/{id}', urls: ['/user/bob', '/user/', '/user'] },
  { pattern: '/a/:x/:y', urls: ['/a/1/2', '/a/1', '/a/1/2/3', '/a//'] },
  { pattern: '/a/:x/mid/:y', urls: ['/a/1/mid/2', '/a/1/2', '/a/1/mid/'] },
  { pattern: '/f_1/:p_1', urls: ['/f_1/v_1', '/f_1/'] },
  // Typed params
  {
    pattern: '/user/{id:int}',
    urls: [
      '/user/42',
      '/user/-7',
      '/user/007',
      '/user/4.2',
      '/user/abc',
      '/user/',
      '/user/999999999999999999999',
    ],
  },
  {
    pattern: '/flag/{on:bool}',
    urls: ['/flag/1', '/flag/0', '/flag/2', '/flag/', '/flag/true'],
  },
  {
    pattern: '/cal/{d:date}',
    urls: [
      '/cal/2014-11-12',
      '/cal/2014-13-12',
      '/cal/2014-02-30',
      '/cal/14-1-1',
      '/cal/',
    ],
  },
  {
    pattern: '/n/{id:int}',
    options: { params: { id: { value: 42, squash: true } } },
    urls: ['/n', '/n/', '/n/7', '/n/x'],
  },
  { pattern: '/s/{v:string}', urls: ['/s/abc', '/s/a/b'] },
  // A declared built-in type replaces an inline string type
  {
    pattern: '/s/{v:string}',
    options: { params: { v: { type: 'int' } } },
    urls: ['/s/7', '/s/abc'],
  },
  // Inline regexps
  {
    pattern: '/hex/{id:[0-9a-fA-F]{1,8}}',
    urls: ['/hex/deadBEEF', '/hex/xyz', '/hex/123456789', '/hex/'],
  },
  {
    pattern: '/hex/{id:[0-9a-f]+}',
    options: { caseInsensitive: true },
    urls: ['/hex/DEAD', '/hex/dead'],
  },
  {
    pattern: '/v/{semver:\\d+\\.\\d+\\.\\d+}',
    urls: ['/v/1.2.3', '/v/1.2', '/v/1x2x3'],
  },
  // Catch-alls
  {
    pattern: '/files/*path',
    urls: ['/files/a/b/c', '/files/', '/files', '/files/a%2Fb'],
  },
  { pattern: '/files/{path:.*}', urls: ['/files/a/b/c', '/files/', '/files'] },
  // Query-suffixed patterns: never affect path matching, never throw
  { pattern: '/welcome?flag', urls: ['/welcome', '/welcome/', '/nope'] },
  { pattern: '/search?q&r', urls: ['/search', '/searchq'] },
  { pattern: '/x?{q:int}', urls: ['/x', '/y'] },
  { pattern: '/list?page-size', urls: ['/list'] },
  { pattern: '/items/:id?sort', urls: ['/items/1', '/items/'] },
  { pattern: '/q?', urls: ['/q', '/q?'] },
  { pattern: '/a?b/c', urls: ['/a', '/a?b/c'] },
  // Defaulted and squashed params
  {
    pattern: '/x/:id',
    options: { params: { id: { value: 'fallback', squash: true } } },
    urls: ['/x', '/x/', '/x/7', '/y', '/x/7/8'],
  },
  {
    pattern: '/x/:id',
    options: { params: { id: { value: 'fallback', squash: false } } },
    urls: ['/x', '/x/', '/x/7'],
  },
  {
    pattern: '/x/:id',
    options: { params: { id: { value: 'fallback', squash: '~' } } },
    urls: ['/x/~', '/x/other', '/x/', '/x'],
  },
  {
    pattern: '/x/:id',
    options: { params: { id: 'shorthand' } },
    urls: ['/x', '/x/', '/x/7'],
  },
  {
    pattern: '/docs/:section/:page',
    options: {
      params: {
        section: { value: 'intro', squash: true },
        page: { value: '1', squash: true },
      },
    },
    urls: ['/docs', '/docs/setup', '/docs/setup/2', '/docs/', '/docs/setup/'],
  },
  // Adversarial static segments (regexp metacharacters must be escaped)
  { pattern: '/a+b', urls: ['/a+b', '/ab', '/aab'] },
  { pattern: '/a(b)c', urls: ['/a(b)c', '/abc'] },
  { pattern: '/file.txt', urls: ['/file.txt', '/fileAtxt'] },
  { pattern: '/a|b', urls: ['/a|b', '/a', '/b'] },
  { pattern: '/$^', urls: ['/$^', '/'] },
  { pattern: '/a b', urls: ['/a b', '/a%20b'] },
  // Unicode static segments
  { pattern: '/café/:x', urls: ['/café/1', '/caf%C3%A9/1', '/cafe/1'] },
];

const allCases = [...appCases, ...featureCases];

const comparisons = allCases.reduce((sum, c) => sum + c.urls.length, 0);

describe(`differential: standalone matcher vs @uirouter/core (${allCases.length} patterns, ${comparisons} comparisons)`, () => {
  for (const { pattern, options, urls } of allCases) {
    const label = options ? `${pattern} ${JSON.stringify(options)}` : pattern;
    it(label, () => {
      const expectedMatcher = coreCompile(pattern, options);
      const actualMatcher = compile(pattern, options);

      for (const url of urls) {
        const expected: unknown = expectedMatcher.exec(url);
        const actual: unknown = exec(actualMatcher, url);
        assert.deepStrictEqual(actual, expected, `'${pattern}' × '${url}'`);
      }
    });
  }
});

interface SearchCase {
  pattern: string;
  options?: UrlMatcherCompileOptions;
  path: string;
  searches: RawParams[];
  hashes?: (string | undefined)[];
}

// Search values as core's location services hand them over: undecoded, a repeated key as an array.
const searchCases: SearchCase[] = [
  {
    pattern: '/s?q&r',
    path: '/s',
    searches: [
      {},
      { q: 'a' },
      { q: 'a b', r: 'c%20d' },
      { q: '' },
      { q: ['1', '2'] },
      { q: [] },
      { other: 'x' },
      { q: '%E6%97%A5' },
      { q: 'x', constructor: 'y' },
    ],
    hashes: [undefined, '', 'frag', 'a#b'],
  },
  {
    pattern: '/s?{n:int}&{b:bool}',
    path: '/s',
    searches: [{ n: '7' }, { n: ['1', '2'] }, { n: 'x' }, { b: '1' }, {}],
  },
  {
    pattern: '/s?q',
    options: { params: { q: { value: 'dflt' } } },
    path: '/s',
    searches: [{}, { q: '' }, { q: 'v' }, { q: ['dflt'] }],
  },
  {
    pattern: '/s?q',
    options: { params: { q: { value: 'dflt', squash: '~' } } },
    path: '/s',
    searches: [{ q: '~' }, { q: 'v' }, {}],
  },
  {
    pattern: '/s?q',
    options: { params: { q: { value: ['a', 'b'] } } },
    path: '/s',
    searches: [{}, { q: 'c' }, { q: ['c', 'd'] }],
  },
  {
    pattern: '/s/:id?q',
    path: '/s/5',
    searches: [{ q: 'a', id: 'ignored' }],
    hashes: ['h'],
  },
  {
    pattern: '/s?{list:path}',
    path: '/s',
    searches: [{ list: 'a%2Fb' }, { list: ['a%2Fb', 'c'] }],
  },
  {
    pattern: '/s?{q:[a-z]+}',
    path: '/s',
    searches: [{ q: 'abc' }, { q: '123' }],
  },
];

describe(`differential: exec() with search and hash vs @uirouter/core (${searchCases.length} patterns)`, () => {
  for (const {
    pattern,
    options,
    path,
    searches,
    hashes = [undefined],
  } of searchCases) {
    const label = options ? `${pattern} ${JSON.stringify(options)}` : pattern;
    it(label, () => {
      const expectedMatcher = coreCompile(pattern, options);
      const actualMatcher = compile(pattern, options);

      for (const search of searches) {
        for (const hash of hashes) {
          const expected: unknown = expectedMatcher.exec(path, search, hash);
          const actual: unknown = exec(actualMatcher, path, search, hash);
          assert.deepStrictEqual(
            actual,
            expected,
            `'${pattern}' × ${JSON.stringify(search)} #${String(hash)}`,
          );
        }
      }
    });
  }

  it('reads custom, replaced and raw types from the search', () => {
    const pattern = '/s?{u:slug}&{v:verbatim}&q&r';
    const params = { r: { value: undefined, raw: true } };
    // eslint-disable-next-line typescript/no-deprecated -- the control group needs core's factory itself
    const factory = typedRouter().urlMatcherFactory;
    const expectedMatcher = coreCompile(pattern, { params }, factory);

    const actualMatcher = urlMatcherFactory({
      types: typeSources['plain objects'](),
    }).compile(pattern, { params });

    for (const search of [
      { u: 'a-b', v: 'x%20y', q: 'one_two', r: 'p%20q' },
      { u: ['a', 'b'], q: ['a_b', 'c'] },
      { u: 'A B' },
    ]) {
      assert.deepStrictEqual(
        exec(actualMatcher, '/s', search),
        expectedMatcher.exec('/s', search),
      );
    }
  });

  it('reads only own search keys, where core also reads inherited ones', () => {
    const pattern = '/s?constructor';
    const options = { params: { constructor: { value: 'd' } } };
    const expected: unknown = coreCompile(pattern, options).exec('/s', {});

    assert.deepEqual(exec(compile(pattern, options), '/s', {}), {
      constructor: 'd',
    });
    assert.notDeepEqual(expected, { constructor: 'd' });
  });
});

// Cases where both implementations must refuse — at compile or at exec.
const throwCases: {
  label: string;
  pattern: string;
  options?: UrlMatcherCompileOptions;
  url?: string;
}[] = [
  { label: 'duplicate param name (colon/colon)', pattern: '/a/:x/:x' },
  { label: 'duplicate param name (colon/curly)', pattern: '/a/:x/{x}' },
  { label: 'duplicate across path and search', pattern: '/a/:x?x' },
  {
    label: 'inline regexp with a capture group',
    pattern: '/u/{id:(a|b)}',
    url: '/u/a',
  },
  {
    label: 'malformed percent-encoding in the url',
    pattern: '/user/:id',
    url: '/user/100%',
  },
  {
    label: 'invalid squash policy',
    pattern: '/x/:id',
    options: {
      params: { id: { value: 'v', squash: 5 } },
    },
    url: '/x/1',
  },
  {
    label: 'default value of the wrong type',
    pattern: '/n/{id:int}',
    options: { params: { id: { value: 'not-int', squash: true } } },
    url: '/n',
  },
];

describe('differential: rejected by both implementations', () => {
  for (const { label, pattern, options, url } of throwCases) {
    it(label, () => {
      assert.throws(
        () => coreCompile(pattern, options).exec(url ?? '/'),
        `core accepted: ${label}`,
      );
      assert.throws(
        () => exec(compile(pattern, options), url ?? '/'),
        `standalone accepted: ${label}`,
      );
    });
  }
});

describe("differential: a rejected default's message", () => {
  // Core interpolates the value; JSON would quote a string and throw on a bigint.
  for (const [label, value] of [
    ['a string', 'x'],
    ['a number', 1.5],
    ['an array', ['a', 'b']],
    ['an object', { a: 1 }],
    ['a bigint', 10n],
  ] as const)
    it(label, () => {
      const params = { id: { value } };
      let expected: unknown;

      try {
        coreCompile('/n/{id:int}', { params }).exec('/n/');
      } catch (error) {
        expected = error;
      }

      assert.ok(expected instanceof Error);
      assert.match(expected.message, /^Default value \(/);
      assert.throws(() => exec(compile('/n/{id:int}', { params }), '/n/'), {
        message: expected.message,
      });
    });
});

// Core's array-mode precedence: an own `array` key decides, then a `[]`
// suffix, then the location default ('auto' for search, false for path).
// Every param core leaves scalar or 'auto' must compile here and agree on
// exec and format; core's true mode is the by-design rejection.
// Core types `array` boolean, but its runtime takes 'auto' too.
const arraySettings: { array?: boolean | 'auto' }[] = [
  {},
  { array: false },
  { array: true },
  { array: 'auto' },
  { array: undefined },
];

const arrayBases: { value?: string; type?: string; raw?: boolean }[] = [
  { value: 'd' },
  { type: 'bool' },
  // Encodes an array as itself, so a path param formats it dash-joined.
  { type: 'any' },
  // Dash-joining comes before the raw branch, so a raw param still joins.
  { type: 'any', raw: true },
];

// The standalone matcher has no `any` until `types` registers one; this is core's.
const { compile: compileWithAny } = urlMatcherFactory({
  // SAFETY: core types its type registry's getter as any; `any` is a built-in.
  types: { any: new UIRouter().urlService.config.type('any') as ParamType },
});

describe('differential: array modes vs @uirouter/core', () => {
  for (const name of ['one', 'one[]'])
    for (const isSearch of [false, true])
      for (const setting of arraySettings)
        for (const base of arrayBases) {
          const pattern = isSearch ? `/s?${name}` : `/s/{${name}}`;
          const declaration = { ...base, ...setting };
          const options = { params: { [name]: declaration } };
          const label = `${pattern} ${JSON.stringify(declaration)}${Object.hasOwn(setting, 'array') && setting.array === undefined ? ' (array: undefined)' : ''}`;

          it(label, () => {
            let expectedMatcher: CoreUrlMatcher;

            try {
              expectedMatcher = coreCompile(pattern, options);
            } catch {
              assert.throws(() => compileWithAny(pattern, options));

              return;
            }

            // SAFETY: core types Param.array boolean; auto-mode search params hold 'auto'.
            const mode = expectedMatcher.parameter(name)?.array as
              | boolean
              | 'auto'
              | undefined;

            if (mode === true) {
              assert.throws(
                () => compileWithAny(pattern, options),
                /Array parameters are not supported/,
              );

              return;
            }

            const actualMatcher = compileWithAny(pattern, options);
            const urls = isSearch ? ['/s'] : ['/s/a', '/s/a-b', '/s/1', '/s/'];

            for (const url of urls) {
              assert.deepStrictEqual(
                exec(actualMatcher, url),
                expectedMatcher.exec(url),
                `'${pattern}' × '${url}'`,
              );
            }

            const values: RawParams[] = [
              {},
              { [name]: 'a' },
              { [name]: 'd' },
              { [name]: true },
              { [name]: false },
              // A scalar mode stringifies an array; 'auto' repeats the key.
              { [name]: ['a', 'b'] },
              { [name]: ['a'] },
              { [name]: [] },
              // Core escapes a dash inside one value of a dash-joined array.
              { [name]: ['a-b', 'c d'] },
            ];

            for (const value of values) {
              assert.deepStrictEqual(
                format(actualMatcher, value),
                expectedMatcher.format(value),
                `'${pattern}'.format(${JSON.stringify(value)})`,
              );
            }
          });
        }
});

// An outcome both implementations must share: a value, or a throw.
const outcome = <T>(fn: () => T): { value: T } | { threw: true } => {
  try {
    return { value: fn() };
  } catch {
    return { threw: true };
  }
};

// 'auto'-mode search params: array defaults, empty arrays and repeated
// values, through exec and format, against core's ArrayType.
const autoArrayPatterns = ['/s?one', '/s?{one:int}', '/s?{one:bool}'];

const autoArrayDefaults: unknown[] = [
  undefined,
  [],
  ['a'],
  ['a', 'b'],
  'a',
  [1, 2],
  [true],
  [''],
];

const autoArraySquash = [undefined, false, true, '~'] as const;

const autoArrayValues: { one?: unknown }[] = [
  {},
  { one: [] },
  { one: ['a'] },
  { one: ['a', 'b'] },
  { one: ['b', 'a'] },
  { one: ['a', 'a', 'a'] },
  { one: 'a' },
  { one: '' },
  { one: null },
  { one: [''] },
  { one: [null] },
  { one: ['a b', 'c&d=e', 'ü'] },
  { one: [1, 2] },
  { one: ['1', 2] },
  { one: [true, false] },
  { one: [0, 1] },
  { one: ['x', 3] },
  { one: '~' },
];

describe('differential: auto array mode query params vs @uirouter/core', () => {
  for (const pattern of autoArrayPatterns)
    for (const value of autoArrayDefaults)
      for (const squash of autoArraySquash) {
        const declaration: ParamDeclaration = {};

        if (value !== undefined) declaration.value = value;

        if (squash !== undefined) declaration.squash = squash;

        const options = { params: { one: declaration } };

        it(`${pattern} ${JSON.stringify(declaration)}`, () => {
          const expectedMatcher = coreCompile(pattern, options);
          const actualMatcher = compile(pattern, options);

          assert.deepStrictEqual(
            outcome(() => exec(actualMatcher, '/s')),
            outcome(() => expectedMatcher.exec('/s')),
            `'${pattern}' × '/s'`,
          );

          for (const values of autoArrayValues) {
            assert.deepStrictEqual(
              outcome(() => format(actualMatcher, values)),
              outcome(() => expectedMatcher.format(values)),
              `'${pattern}'.format(${JSON.stringify(values)})`,
            );
          }
        });
      }

  // Shorthand array defaults, an explicit 'auto', and a [] suffix opted out of true mode.
  const declarationForms: {
    pattern: string;
    params: UrlMatcherCompileOptions['params'];
  }[] = [
    { pattern: '/s?one', params: { one: ['a', 'b'] } },
    { pattern: '/s?one', params: { one: [] } },
    { pattern: '/s?one', params: { one: { value: ['a'], array: 'auto' } } },
    { pattern: '/s?one[]', params: { 'one[]': { value: [], array: 'auto' } } },
    {
      pattern: '/s?one&two',
      params: { one: ['a'], two: { value: ['x', 'y'] } },
    },
    {
      pattern: '/s/:id?one',
      params: { one: { value: ['a', 'b'], squash: true } },
    },
  ];

  for (const { pattern, params } of declarationForms)
    it(`${pattern} ${JSON.stringify(params)}`, () => {
      const expectedMatcher = coreCompile(pattern, { params });
      const actualMatcher = compile(pattern, { params });

      assert.deepStrictEqual(
        outcome(() => exec(actualMatcher, '/s')),
        outcome(() => expectedMatcher.exec('/s')),
      );

      for (const values of autoArrayValues) {
        const withPath = { id: 'p', ...values, two: values.one };

        assert.deepStrictEqual(
          outcome(() => format(actualMatcher, withPath)),
          outcome(() => expectedMatcher.format(withPath)),
          `'${pattern}'.format(${JSON.stringify(withPath)})`,
        );
      }
    });

  // Scalar params reject an array default in both: at exec/format, never compile.
  for (const [pattern, params] of [
    ['/s/:one', { one: { value: ['a'] } }],
    ['/s?one', { one: { value: ['a'], array: false } }],
  ] as const)
    it(`${pattern} ${JSON.stringify(params)} rejects its default`, () => {
      const expectedMatcher = coreCompile(pattern, { params });
      const actualMatcher = compile(pattern, { params });

      assert.throws(() => expectedMatcher.format({}));
      assert.throws(() => format(actualMatcher, {}));
    });
});

// Divergences by design: the standalone matcher fails at compile where core
// supports features that are out of scope for pathname matching. Documented
// here so a scope change shows up as a test change.
describe('differential: standalone-only compile rejections (supported upstream)', () => {
  it('array params', () => {
    assert.ok(coreCompile('/a/{ids[]}'));
    assert.throws(
      () => compile('/a/{ids[]}'),
      /Array parameters are not supported/,
    );
  });

  it('function (injected) defaults', () => {
    const options = {
      params: { id: { value: () => 'fallback', squash: true } },
    };

    assert.deepStrictEqual(coreCompile('/x/:id', options).exec('/x'), {
      id: 'fallback',
    });
    assert.throws(
      () => compile('/x/:id', options),
      /Function \(injected\) defaults/,
    );
  });

  it('the json type', () => {
    assert.ok(coreCompile('/a/{x:json}'));
    assert.throws(() => compile('/a/{x:json}'), /not supported/);
  });

  it('replace configs', () => {
    const options = {
      params: { id: { value: 'v', replace: [{ from: 'a', to: 'b' }] } },
    };

    assert.ok(coreCompile('/a/:id', options));
    assert.throws(
      () => compile('/a/:id', options),
      /'replace' is not supported/,
    );
  });
});

// The same divergence guard for the inverse direction: every pattern/values
// pair formats through BOTH implementations and the built urls (or null
// verdicts, when a value fails validation) must be identical.
interface FormatCase {
  pattern: string;
  options?: UrlMatcherCompileOptions;
  values: RawParams[];
}

const formatCases: FormatCase[] = [
  // Static patterns (segments are emitted raw, never re-encoded)
  { pattern: '/hello', values: [{}] },
  { pattern: '/hello/', values: [{}] },
  { pattern: '', values: [{}] },
  { pattern: '/a b', values: [{}] },
  { pattern: '/café/:x', values: [{ x: '1' }, { x: 'ü' }] },
  // Plain path params: encoding, empty and missing values
  {
    pattern: '/user/:id',
    values: [
      { id: 'bob' },
      { id: '' },
      {},
      { id: 'b ob' },
      { id: 'a/b' },
      { id: '日本' },
      { id: 'b.b-c_d' },
      { id: 'x%y' },
    ],
  },
  {
    pattern: '/a/:x/:y',
    values: [{ x: '1', y: '2' }, { x: '1' }, { x: '', y: '' }],
  },
  // Non-string values for untyped params: core's default types decode them
  // stringly (RawParams admits them), never rejecting at validation.
  {
    pattern: '/p/:x',
    values: [{ x: 0 }, { x: 123 }, { x: false }, { x: true }],
  },
  { pattern: '/s?flag', values: [{ flag: 0 }, { flag: false }, { flag: 123 }] },
  // Typed params: normalization and validation failures (null verdicts)
  {
    pattern: '/user/{id:int}',
    values: [
      { id: 42 },
      { id: '42' },
      { id: -7 },
      { id: 4.2 },
      { id: 'abc' },
      {},
    ],
  },
  {
    pattern: '/flag/{on:bool}',
    values: [{ on: true }, { on: false }, { on: 1 }, { on: '1' }, {}],
  },
  {
    pattern: '/cal/{d:date}',
    values: [
      { d: new Date(2014, 10, 12) },
      { d: '2014-11-12' },
      { d: 'nope' },
      {},
    ],
  },
  // Inline regexps validate the encoded form
  {
    pattern: '/hex/{id:[0-9a-fA-F]{1,8}}',
    values: [{ id: 'deadBEEF' }, { id: 'xyz' }, {}],
  },
  // Catch-alls are percent-encoded like any other param
  { pattern: '/files/*path', values: [{ path: 'a/b/c' }, { path: '' }, {}] },
  { pattern: '/files/{path:.*}', values: [{ path: 'a/b/c' }] },
  // Defaults and squash policies
  {
    pattern: '/x/:id',
    options: { params: { id: { value: 'fallback', squash: true } } },
    values: [{}, { id: 'fallback' }, { id: '7' }, { id: '' }],
  },
  {
    pattern: '/x/:id',
    options: { params: { id: { value: 'fallback', squash: false } } },
    values: [{}, { id: 'fallback' }, { id: '7' }],
  },
  {
    pattern: '/x/:id',
    options: { params: { id: { value: 'fallback', squash: '~' } } },
    values: [{}, { id: 'fallback' }, { id: '7' }],
  },
  {
    pattern: '/n/{id:int}',
    options: { params: { id: { value: 42, squash: true } } },
    values: [{}, { id: 42 }, { id: 7 }, { id: '42' }],
  },
  {
    pattern: '/docs/:section/:page',
    options: {
      params: {
        section: { value: 'intro', squash: true },
        page: { value: '1', squash: true },
      },
    },
    values: [
      {},
      { section: 'setup' },
      { section: 'setup', page: '2' },
      { page: '2' },
    ],
  },
  // Search params render as a query string; defaults obey the squash policy
  {
    pattern: '/items/:id?sort',
    values: [
      { id: '1', sort: 'asc' },
      { id: '1' },
      { id: '1', sort: '' },
      { id: '1', sort: 'a b' },
    ],
  },
  { pattern: '/search?q&r', values: [{ q: 'a', r: 'b' }, { q: 'a' }, {}] },
  { pattern: '/x?{q:int}', values: [{ q: 5 }, { q: 'nope' }, {}] },
  { pattern: '/x?{f:bool}', values: [{ f: true }, { f: false }, {}] },
  {
    pattern: '/inbox?page',
    options: { params: { page: { value: '1' } } },
    values: [{}, { page: '1' }, { page: '2' }],
  },
  {
    pattern: '/inbox?page',
    options: { params: { page: { value: '1', squash: true } } },
    values: [{}, { page: '2' }],
  },
  // The '#' pseudo-param appends a fragment, unencoded
  {
    pattern: '/user/:id?q',
    values: [
      { id: 'bob', q: 'yes', '#': 'frag' },
      { id: 'bob', '#': 'a b' },
    ],
  },
];

// Only signs must match: core and the port build different token arrays.
const sign = (n: number) => (n < 0 ? -1 : n > 0 ? 1 : 0);

const specificityPatterns = [
  '/a/:y',
  '/:x/b',
  '/users/new',
  '/users/:id',
  '/users/:id/edit',
  '/:a/:b',
  '/files/:path',
  '/files/shared',
  '/',
  '/a',
  '/a/b/:z',
  '/a/:m/c',
  // Search params carry no path weight: '/users/new?q' ties '/users/new'.
  '/users/new?q',
  '/users/:id?sort&page',
];

describe(`differential: compare vs @uirouter/core (${specificityPatterns.length} patterns, all pairs)`, () => {
  for (const left of specificityPatterns) {
    for (const right of specificityPatterns) {
      it(`compare('${left}', '${right}')`, () => {
        const expected = sign(
          CoreUrlMatcher.compare(coreCompile(left), coreCompile(right)),
        );

        const actual = sign(compare(compile(left), compile(right)));
        assert.equal(actual, expected);
      });
    }
  }
});

const formatComparisons = formatCases.reduce(
  (sum, c) => sum + c.values.length,
  0,
);

describe(`differential: format() vs @uirouter/core (${formatCases.length} patterns, ${formatComparisons} comparisons)`, () => {
  for (const { pattern, options, values } of formatCases) {
    const label = options ? `${pattern} ${JSON.stringify(options)}` : pattern;
    it(label, () => {
      const expectedMatcher = coreCompile(pattern, options);
      const actualMatcher = compile(pattern, options);

      for (const value of values) {
        const expected: unknown = expectedMatcher.format(value);
        const actual: unknown = format(actualMatcher, value);
        assert.deepStrictEqual(
          actual,
          expected,
          `'${pattern}'.format(${JSON.stringify(value)})`,
        );
      }
    });
  }
});

// A declared `raw` outranks the type's: core's Param.raw, read by format.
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

const formatValues: RawParams[] = [{ one: 'a b/c' }, { one: 'x%y?z' }];

const rawCases: {
  pattern: string;
  params: UrlMatcherCompileOptions['params'];
  values?: RawParams[];
  urls?: string[];
}[] = [
  { pattern: '/s/{one}', params: { one: { raw: true, value: 'd' } } },
  { pattern: '/s/{one}', params: { one: { type: 'path', raw: true } } },
  { pattern: '/s/{one}', params: { one: { type: rawType, raw: false } } },
  { pattern: '/s/{one}', params: { one: { type: rawType } } },
  { pattern: '/s?one', params: { one: { raw: true, value: 'd' } } },
  { pattern: '/s?one', params: { one: { type: rawType, raw: false } } },
  { pattern: '/s?one', params: { one: { type: rawType } } },
  // Core coerces a declared raw with !!, and an undefined one reads the type's.
  ...[1, 0, null, '', 'yes', undefined].flatMap((raw) => [
    { pattern: '/s/{one}', params: { one: { type: 'string', raw } } },
    { pattern: '/s/{one}', params: { one: { type: rawType, raw } } },
    { pattern: '/s?one', params: { one: { type: 'string', raw } } },
  ]),
  // Squash: a squashed default writes the policy, never the raw value.
  ...[true, false, '~', 'a b'].flatMap((squash) => [
    {
      pattern: '/s/{one}/t',
      params: { one: { raw: true, value: 'd e', squash } },
      values: [...formatValues, {}, { one: 'd e' }],
    },
    {
      pattern: '/s/{one}/t',
      params: { one: { type: rawType, raw: false, value: 'd e', squash } },
      values: [...formatValues, {}, { one: 'd e' }],
    },
  ]),
  // Splats and typed placeholders take their type from the pattern; `raw` alone
  // is no longhand key, so `dynamic` keeps each declaration longhand.
  { pattern: '/s/*one', params: { one: { dynamic: false, raw: true } } },
  { pattern: '/s/*one', params: { one: { dynamic: false, raw: false } } },
  { pattern: '/s/{one:path}', params: { one: { dynamic: false, raw: true } } },
  {
    pattern: '/s/{one:[a-z %/]+}',
    params: { one: { dynamic: false, raw: true } },
  },
  {
    pattern: '/s/{one:int}',
    params: { one: { dynamic: false, raw: true } },
    values: [{ one: 12 }, { one: 'a b' }],
  },
];

// Decoding in exec reads the type's raw, never the declaration's, as core.
const rawUrls = [
  '/s/a%20b',
  '/s/a%2Fb',
  '/s/x%25y',
  '/s/a b',
  '/s/12',
  '/s/a/b',
  '/s',
  '/s/t',
  '/s/~/t',
  '/s/d%20e/t',
  '/s/a%20b/t',
  '/s?one=a%20b',
];

describe(`differential: a declared raw in format() and exec() vs @uirouter/core (${rawCases.length} patterns)`, () => {
  rawCases.forEach(({ pattern, params, values = formatValues }, index) => {
    it(`#${index} ${pattern} ${JSON.stringify(params)}`, () => {
      const expectedMatcher = coreCompile(pattern, { params });
      const actualMatcher = compile(pattern, { params });

      assert.deepStrictEqual(
        [...actualMatcher.pathParams, ...actualMatcher.searchParams].map(
          ({ id, raw }) => [id, raw],
        ),
        expectedMatcher.parameters().map(({ id, raw }) => [id, raw]),
        `'${pattern}' param raw`,
      );

      for (const value of values) {
        const expected: unknown = expectedMatcher.format(value);
        assert.deepStrictEqual(
          format(actualMatcher, value),
          expected,
          `'${pattern}'.format(${JSON.stringify(value)})`,
        );
      }

      for (const url of rawUrls) {
        const expected: unknown = expectedMatcher.exec(url);
        assert.deepStrictEqual(
          exec(actualMatcher, url),
          expected,
          `'${pattern}'.exec(${JSON.stringify(url)})`,
        );
      }
    });
  });
});

// Router-wide defaultSquashPolicy: a defaulted param that declares no squash
// takes the factory's policy, in exec and format alike.
const squashPolicies = [undefined, false, true, '~'] as const;

const defaultPolicyCases: (DifferentialCase & { values: RawParams[] })[] = [
  {
    pattern: '/x/:id',
    options: { params: { id: { value: 'fallback' } } },
    urls: ['/x', '/x/', '/x/~', '/x/fallback', '/x/7'],
    values: [{}, { id: 'fallback' }, { id: '7' }],
  },
  {
    pattern: '/docs/:section/page',
    options: { params: { section: { value: 'intro' } } },
    urls: [
      '/docs/page',
      '/docs//page',
      '/docs/~/page',
      '/docs/intro/page',
      '/docs/guide/page',
    ],
    values: [{}, { section: 'intro' }, { section: 'guide' }],
  },
  {
    pattern: '/n/{id:int}',
    options: { params: { id: { value: 42 } } },
    urls: ['/n', '/n/', '/n/~', '/n/42', '/n/7'],
    values: [{}, { id: 42 }, { id: 7 }],
  },
  {
    pattern: '/inbox?page',
    options: { params: { page: { value: '1' } } },
    urls: ['/inbox'],
    values: [{}, { page: '1' }, { page: '2' }],
  },
  // A declared squash outranks the router-wide policy.
  {
    pattern: '/x/:id',
    options: { params: { id: { value: 'fallback', squash: false } } },
    urls: ['/x', '/x/', '/x/~', '/x/7'],
    values: [{}, { id: '7' }],
  },
  {
    pattern: '/x/:id',
    options: { params: { id: { value: 'fallback', squash: true } } },
    urls: ['/x', '/x/', '/x/~', '/x/7'],
    values: [{}, { id: '7' }],
  },
  {
    pattern: '/x/:id',
    options: { params: { id: { value: 'fallback', squash: '-' } } },
    urls: ['/x', '/x/-', '/x/~', '/x/7'],
    values: [{}, { id: '7' }],
  },
];

for (const policy of squashPolicies) {
  describe(`differential: defaultSquashPolicy ${String(policy)} vs @uirouter/core (${defaultPolicyCases.length} patterns)`, () => {
    const router = new UIRouter();
    router.urlService.config.defaultSquashPolicy(policy);
    // eslint-disable-next-line typescript/no-deprecated -- the control group needs core's factory itself, not the urlService facade
    const factory = router.urlMatcherFactory;

    const policyCompile = urlMatcherFactory(
      policy === undefined ? {} : { defaultSquashPolicy: policy },
    ).compile;

    for (const { pattern, options, urls, values } of defaultPolicyCases) {
      it(`${pattern} ${JSON.stringify(options)}`, () => {
        const expectedMatcher = coreCompile(pattern, options, factory);
        const actualMatcher = policyCompile(pattern, options);

        for (const url of urls) {
          const expected: unknown = expectedMatcher.exec(url);
          const actual: unknown = exec(actualMatcher, url);
          assert.deepStrictEqual(actual, expected, `'${pattern}' × '${url}'`);
        }

        for (const value of values) {
          const expected: unknown = expectedMatcher.format(value);
          const actual: unknown = format(actualMatcher, value);
          assert.deepStrictEqual(
            actual,
            expected,
            `'${pattern}'.format(${JSON.stringify(value)})`,
          );
        }
      });
    }
  });
}

const thrownMessage = (fn: () => void): string | undefined => {
  try {
    fn();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }

  return undefined;
};

describe('differential: invalid defaultSquashPolicy rejected by both implementations', () => {
  for (const policy of [null, 5, {}]) {
    const label = JSON.stringify(policy);
    it(label, () => {
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions, anti-slop/require-safety-comment-for-type-assertion -- deliberately ill-typed policy exercises the runtime check
      const invalid = policy as unknown as boolean;

      const expected = thrownMessage(() =>
        new UIRouter().urlService.config.defaultSquashPolicy(invalid),
      );

      assert.ok(expected, `core accepted: ${label}`);
      assert.equal(
        thrownMessage(() =>
          urlMatcherFactory({ defaultSquashPolicy: invalid }),
        ),
        expected,
      );
    });
  }
});

// Custom and replaced param types: one definition set registered with core
// (type() for a new name, patched in place for a built-in, as
// @uirouter/angularjs patches path) and handed to the compiler as `types`.
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof -- ParamType members take core's untyped values */
const isText = (value: unknown): value is string => typeof value === 'string';

const typeDefinitions = {
  hex: {
    pattern: /[0-9a-f]+/,
    is: (value: unknown) =>
      typeof value === 'number' && Number.isInteger(value) && value >= 0,
    encode: (value: unknown) => Number(value).toString(16),
    decode: (value: string) => parseInt(value, 16),
    equals: (a: unknown, b: unknown) => a === b,
  },
  slug: {
    pattern: /[a-z0-9-]+/,
    is: (value: unknown) => isText(value) && /^[a-z0-9-]*$/.test(value),
    encode: (value: unknown) => String(value),
    decode: (value: string) => value,
    equals: (a: unknown, b: unknown) => a === b,
  },
  verbatim: {
    pattern: /[^/]*/,
    raw: true,
    is: isText,
    encode: (value: unknown) => String(value),
    decode: (value: string) => value,
    equals: (a: unknown, b: unknown) => a === b,
  },
  // Ng1LocationServices.monkeyPatchPathParameterType.
  path: {
    pattern: /[^/]*/,
    is: isText,
    encode: (value: unknown) =>
      String(value).replace(/~|\//g, (m) => (m === '~' ? '~~' : '~2F')),
    decode: (value: string) =>
      value.replace(/~~|~2F/g, (m) => (m === '~~' ? '~' : '/')),
    equals: (a: unknown, b: unknown) => a === b,
  },
  query: {
    pattern: /.*/,
    is: isText,
    encode: (value: unknown) => String(value).replace(/ /g, '_'),
    decode: (value: string) => value.replace(/_/g, ' '),
    equals: (a: unknown, b: unknown) => a === b,
  },
  bool: {
    pattern: /yes|no/,
    is: (value: unknown) => typeof value === 'boolean',
    encode: (value: unknown) => (value ? 'yes' : 'no'),
    decode: (value: string) => value === 'yes',
    equals: (a: unknown, b: unknown) => a === b,
  },
} satisfies Record<string, ParamTypeDefinition>;
/* oxlint-enable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof */

type TypeName = keyof typeof typeDefinitions;

// SAFETY: Object.keys of a literal object lists exactly its keys.
const typeNames = Object.keys(typeDefinitions) as TypeName[];

// A router whose registry holds every definition: new names registered, built-ins patched.
const typedRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(html5MemoryLocationPlugin);
  const { config } = router.urlService;

  for (const name of typeNames) {
    // SAFETY: core types its type registry's getter as any.
    const builtin = config.type(name) as ParamType | undefined;

    if (builtin) Object.assign(builtin, typeDefinitions[name]);
    else config.type(name, typeDefinitions[name]);
  }

  return router;
};

// The compiler's `types`: plain objects, or the core router's own ParamType instances.
const typeSources = {
  'plain objects': (): ParamTypes =>
    Object.fromEntries(
      typeNames.map((name) => [name, { name, ...typeDefinitions[name] }]),
    ),
  'core ParamType instances': (): ParamTypes => {
    const { config } = typedRouter().urlService;

    return Object.fromEntries(
      // SAFETY: core types its type registry's getter as any; each name is registered.
      typeNames.map((name) => [name, config.type(name) as ParamType]),
    );
  },
};

interface TypedCase {
  pattern: string;
  params?: UrlMatcherCompileOptions['params'];
  urls: string[];
  values: RawParams[];
}

const typedCases: TypedCase[] = [
  {
    pattern: '/h/{n:hex}',
    urls: ['/h/ff', '/h/FF', '/h/0', '/h/', '/h/xyz'],
    values: [{ n: 255 }, { n: 0 }, { n: 'ff' }, { n: -1 }, { n: 'zz' }, {}],
  },
  {
    pattern: '/h/:n',
    params: { n: { type: 'hex', value: 16, squash: true } },
    urls: ['/h', '/h/', '/h/10', '/h/1f'],
    values: [{}, { n: 16 }, { n: 31 }],
  },
  {
    pattern: '/s/{v:string}',
    params: { v: { type: 'hex' } },
    urls: ['/s/ff', '/s/zz'],
    values: [{ v: 255 }, { v: 'x' }],
  },
  {
    pattern: '/h?{n:hex}',
    urls: ['/h'],
    values: [{ n: 255 }, { n: [1, 255] }, { n: [] }, { n: 'zz' }, {}],
  },
  {
    pattern: '/h?n',
    params: { n: { type: 'hex', value: [1, 2] } },
    urls: ['/h'],
    values: [{}, { n: [1, 2] }, { n: [2, 1] }, { n: [] }, { n: 3 }],
  },
  {
    pattern: '/s/{v:slug}',
    urls: ['/s/a-b', '/s/A', '/s/'],
    values: [{ v: 'a-b' }, { v: 'A B' }, { v: '' }],
  },
  {
    pattern: '/r/{v:verbatim}?{w:verbatim}',
    urls: ['/r/a%20b', '/r/é'],
    values: [{ v: 'a b', w: 'c d' }, { v: 'é' }],
  },
  {
    pattern: '/p/:v',
    urls: ['/p/a~2Fb~~c', '/p/a', '/p/a%2Fb', '/p/'],
    values: [{ v: 'a/b~c' }, { v: '~' }, { v: '' }, { v: ' ' }, {}],
  },
  {
    pattern: '/p/{v:[a-z~0-9]+}',
    urls: ['/p/a~2Fb', '/p/A', '/p/a~~'],
    values: [{ v: 'a/b' }, { v: 'A' }, { v: 'a~' }],
  },
  {
    pattern: '/p/*rest',
    urls: ['/p/a~2Fb/c', '/p/'],
    values: [{ rest: 'a/b' }, { rest: 'a~b/c' }],
  },
  {
    pattern: '/p/{v:path}',
    urls: ['/p/a~2Fb'],
    values: [{ v: 'a/b' }],
  },
  {
    pattern: '/q?v&{w:query}',
    urls: ['/q'],
    values: [{ v: 'a b', w: 'c d' }, { v: ['a b', 'c'] }, { v: '' }, {}],
  },
  {
    pattern: '/q?v',
    params: { v: { value: 'a b', squash: true } },
    urls: ['/q'],
    values: [{}, { v: 'a b' }, { v: 'a_b' }],
  },
  {
    pattern: '/b/{on:bool}',
    urls: ['/b/yes', '/b/no', '/b/1'],
    values: [{ on: true }, { on: false }, { on: 'yes' }, { on: 1 }, {}],
  },
  {
    pattern: '/b/:on',
    params: { on: { type: 'bool', value: false, squash: true } },
    urls: ['/b', '/b/yes', '/b/no'],
    values: [{}, { on: true }, { on: false }],
  },
];

for (const [source, types] of Object.entries(typeSources))
  describe(`differential: custom and replaced param types (${source}) vs @uirouter/core`, () => {
    // eslint-disable-next-line typescript/no-deprecated -- the control group needs core's factory itself, not the urlService facade
    const { urlMatcherFactory: typedFactory } = typedRouter();
    const typed = urlMatcherFactory({ types: types() });

    for (const { pattern, params, urls, values } of typedCases)
      it(params ? `${pattern} ${JSON.stringify(params)}` : pattern, () => {
        const expectedMatcher = coreCompile(pattern, { params }, typedFactory);
        const actualMatcher = typed.compile(pattern, { params });

        for (const url of urls)
          assert.deepStrictEqual(
            outcome(() => exec(actualMatcher, url)),
            outcome(() => expectedMatcher.exec(url)),
            `'${pattern}' × '${url}'`,
          );

        for (const value of values)
          assert.deepStrictEqual(
            outcome(() => format(actualMatcher, value)),
            outcome(() => expectedMatcher.format(value)),
            `'${pattern}'.format(${JSON.stringify(value)})`,
          );
      });

    it('compare', () => {
      const specificity = [
        '/h/{n:hex}',
        '/h/new',
        '/h/:n',
        '/p/{v:[a-z]+}',
        '/p/x',
        '/b/{on:bool}?{n:hex}',
      ];

      for (const left of specificity)
        for (const right of specificity)
          assert.equal(
            sign(compare(typed.compile(left), typed.compile(right))),
            sign(
              CoreUrlMatcher.compare(
                coreCompile(left, {}, typedFactory),
                coreCompile(right, {}, typedFactory),
              ),
            ),
            `compare('${left}', '${right}')`,
          );
    });

    it('redirects', () => {
      const routes = (): RouteDeclaration[] => [
        { name: 'item', url: '/items/{n:hex}' },
        { name: 'search', url: '/search?q&{on:bool}' },
      ];

      const rules = [
        { pattern: '/old/{n:hex}', to: 'item' },
        { pattern: '/find/:q', to: 'search' },
        { pattern: '/flag/{on:bool}', to: 'search' },
      ];

      const router = typedRouter();
      router.stateService.defaultErrorHandler(() => {});
      routes().forEach((state) => router.stateRegistry.register(state));
      // eslint-disable-next-line typescript/no-deprecated -- the control group needs core's factory itself, not the urlService facade
      const { urlMatcherFactory: routerFactory } = router;

      const redirect = compileRedirects({
        routes: routes(),
        rules,
        config: { types: types() },
      });

      // Core's side: the rule's matcher reads the params, the target state's href spells them.
      const coreRedirect = (pathname: string): string | null => {
        for (const { pattern, to } of rules) {
          const params = coreCompile(pattern, {}, routerFactory).exec(pathname);

          if (params) return router.stateService.href(to, params);
        }

        return null;
      };

      for (const pathname of [
        '/old/ff',
        '/old/zz',
        '/find/a~2Fb~~c',
        '/find/a%20b',
        '/flag/yes',
        '/flag/no',
        '/flag/1',
        '/elsewhere',
      ])
        assert.equal(redirect(pathname), coreRedirect(pathname), pathname);
    });
  });
