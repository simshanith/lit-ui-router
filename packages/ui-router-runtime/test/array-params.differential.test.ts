import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { UIRouter as CoreRouter } from '@uirouter/core';

import { compatRuntime, coreOracle, runCoreSpec } from './core-spec-engine.ts';
import type { CoreSpecEngine } from './core-spec-engine.ts';
import { caseTrace, runtimeUrlRulesFirst, settle } from './engine-router.ts';
import type { CaseState, RouterEngine } from './engine-router.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';

/* oxlint-disable anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type, anti-slop/no-chained-type-assertions -- params are core's untyped (`any`) values, and core's router type and the runtime's share no declared type */

// Array params (#2919) against @uirouter/core: the upstream specs the
// core-spec suite leaves out, transitions over them, and a seeded fuzz of
// exec() and format() over every array mode, type, default and squash policy.

type Params = Record<string, unknown>;

type Check = ['exec', string, Params?] | ['format', Params];

const compile = (router: CoreRouter, pattern: string, params?: Params) =>
  // oxlint-disable-next-line typescript/no-deprecated -- the member core's own specs compile through
  router.urlMatcherFactory.compile(pattern, { state: { params } });

/** Titled as upstream titles them; `expected` restates the spec's assertions. */
const UPSTREAM: {
  label: string;
  pattern: string;
  params?: Params;
  checks: [...Check, expected: unknown][];
}[] = [
  {
    label:
      'multivalue-path-parameters should be split on - in url and wrapped in an array if array: true',
    pattern: '/foo/:param1',
    params: { param1: { array: true } },
    checks: [
      ['exec', '/foo/', undefined, { param1: undefined }],
      ['exec', '/foo/bar', undefined, { param1: ['bar'] }],
      ['exec', '/foo/bar-baz', undefined, { param1: ['bar', 'baz'] }],
      ['format', { param1: [] }, '/foo/'],
      ['format', { param1: ['bar'] }, '/foo/bar'],
      ['format', { param1: ['bar', 'baz'] }, '/foo/bar-baz'],
    ],
  },
  {
    label:
      'multivalue-path-parameters should behave similar to multi-value query params',
    pattern: '/foo/:param1[]',
    checks: [
      ['format', { 'param1[]': undefined }, '/foo/'],
      ['format', { 'param1[]': [] }, '/foo/'],
      ['format', { 'param1[]': '' }, '/foo/'],
      ['format', { 'param1[]': '1' }, '/foo/1'],
      ['format', { 'param1[]': ['1'] }, '/foo/1'],
      ['format', { 'param1[]': ['1', '2'] }, '/foo/1-2'],
      ['exec', '/foo/', undefined, { 'param1[]': undefined }],
      ['exec', '/foo/1', undefined, { 'param1[]': ['1'] }],
      ['exec', '/foo/1-2', undefined, { 'param1[]': ['1', '2'] }],
    ],
  },
  {
    label:
      "multivalue-path-parameters should allow path param arrays with '-' in the values",
    pattern: '/foo/:param1[]',
    checks: [
      ['exec', String.raw`/foo/bar\-`, undefined, { 'param1[]': ['bar-'] }],
      ['format', { 'param1[]': ['bar-'] }, '/foo/bar%5C%2D'],
      [
        'format',
        { 'param1[]': ['bar-bar-bar-', '-baz-baz-baz'] },
        '/foo/bar%5C%2Dbar%5C%2Dbar%5C%2D-%5C%2Dbaz%5C%2Dbaz%5C%2Dbaz',
      ],
    ],
  },
  {
    label:
      'multivalue-query-parameters should return default value, if query param is missing.',
    pattern: '/state?param1&param2&param3',
    params: {
      param1: 'value1',
      param2: { array: true, value: ['value2'] },
      param3: { array: true, value: [] },
    },
    checks: [
      [
        'exec',
        '/state',
        undefined,
        { param1: 'value1', param2: ['value2'], param3: [] },
      ],
    ],
  },
];

describe("array params: core's own specs", () => {
  for (const engine of [coreOracle, compatRuntime])
    for (const { label, pattern, params, checks } of UPSTREAM)
      it(`${label} (${engine.name})`, () => {
        // SAFETY: compat's router claims core's surface.
        const router = engine.create(true) as unknown as CoreRouter;
        const matcher = compile(router, pattern, params);

        for (const [method, input, ...rest] of checks) {
          const expected = rest.at(-1);

          assert.deepEqual(
            method === 'exec'
              ? { ...matcher.exec(input) }
              : matcher.format(input),
            expected,
          );
        }
      });

  for (const engine of [coreOracle, compatRuntime])
    it(`multivalue-query-parameters should handle .is() and .equals() for arrays of values (${engine.name})`, () => {
      // SAFETY: as above.
      const router = engine.create(true) as unknown as CoreRouter;

      const [ints, dates] = router.stateRegistry
        .register({ name: 's', url: '/foo?{param1:int}&{param2:date}' })
        .parameters({ inherit: false });

      const days = [new Date(2014, 11, 15), new Date(2014, 10, 15)];

      assert.equal(ints.type.is([1, 2, 3]), true);
      assert.equal(ints.type.is([1, '2', 3]), false);
      assert.equal(ints.type.equals([1, 2, 3], [1, 2, 3]), true);
      assert.equal(ints.type.equals([1, 2, 3], [1, 2]), false);
      assert.equal(dates.type.equals(days, [...days]), true);
      assert.equal(
        dates.type.equals([days[0], new Date(2014, 9, 15)], days),
        false,
      );
    });
});

const STATES: CaseState[] = [
  { name: 'home', url: '/home' },
  {
    name: 'list',
    url: '/list/{ids[]:string}?tags&{on[]:bool}',
    params: { tags: { array: true, dynamic: true } },
  },
  { name: 'list.item', url: '/item/:slug' },
  {
    name: 'squash',
    url: '/squash/:a/end?b',
    params: {
      a: { array: true, value: ['x', 'y'], squash: true },
      b: { array: true, value: ['1'], squash: '~' },
    },
  },
  {
    name: 'config',
    url: '/config',
    params: {
      any: { array: true, value: null },
      'json[]': { type: 'json', value: [{ a: 1 }] },
      required: { array: true },
      off: { array: undefined, value: 'v' },
    },
  },
];

const TARGETS: [string, Params?][] = [
  ['list', { 'ids[]': 'a' }],
  ['list', { 'ids[]': ['a'] }],
  ['list', { 'ids[]': ['a', 'b-c'], tags: 'x', 'on[]': [true, false] }],
  ['list.item', { slug: 's' }],
  ['list', { 'ids[]': [], tags: [] }],
  ['list', { 'ids[]': ['a', 1] }],
  ['squash'],
  ['squash', { a: ['x', 'y'], b: '1' }],
  ['squash', { a: ['x'], b: ['1', '2'] }],
  ['config'],
  ['config', { any: 1, 'json[]': { b: 2 }, required: 'r' }],
  ['config', { any: [1, 2], 'json[]': [], required: [undefined] }],
];

const URLS = [
  '/list/a',
  '/list/a-b?tags=1',
  '/list/a-b?tags=1&tags=2&on[]=1',
  String.raw`/list/a\-b-c`,
  '/list/a%5C%2Db-c',
  '/squash/end',
  '/squash/x-y/end?b=1',
  '/squash/z/end?b=~',
  '/config',
];

const traceRouter = async (engine: RouterEngine): Promise<string[]> => {
  const router = engine.create(true);
  const trace = caseTrace(engine, router);
  const { stateRegistry, stateService, urlService } = router;

  for (const state of STATES) stateRegistry.register({ ...state });

  for (const [name, params] of TARGETS) {
    trace.attempt(`href ${name}`, () => stateService.href(name, params));
    trace.attempt(`is ${name}`, () => stateService.is(name, params));
    await trace.outcome(`go ${name}`, stateService.go(name, params));
    trace.where();
    trace.attempt(`is ${name}`, () => stateService.is(name, params));
  }

  for (const url of URLS) {
    urlService.url(url);
    urlService.sync();
    await settle();
    trace.where(url);
  }

  return trace.lines;
};

describe('array params: transitions and urls', () => {
  for (const engine of [runtimeUrlRulesFirst, compatRuntime])
    it(`match core on ${engine.name}`, async () => {
      assert.deepEqual(
        await traceRouter(engine),
        await traceRouter(coreOracle),
      );
    });
});

const flags = (engine: CoreSpecEngine, params: Params, url: string) =>
  runCoreSpec(engine, {
    label: '',
    expected: [],
    run(router, trace) {
      trace.attempt('register', () =>
        router.stateRegistry
          .register({ name: 's', url, params })
          .parameters({ inherit: false })
          .map((param) => [param.id, param.array || false, String(param)]),
      );
    },
  });

describe('array params: Param#array and toString()', () => {
  const cases: [string, Params][] = [
    ['/:a/:b[]?c&d&e[]', { b: 1, d: { array: true }, cfg: 1, 'cfg[]': null }],
    ['/:a[]?b', { 'a[]': { array: false }, b: { array: false } }],
    ['/:a', { a: { array: 'auto' } }],
    ['/', { a: { array: 'auto' } }],
    ['/:u[]', { 'u[]': { array: undefined }, 'c[]': { array: undefined } }],
    ['/:a', { a: { array: 'other' } }],
  ];

  for (const [url, params] of cases)
    it(`match core for ${url} ${JSON.stringify(params)}`, async () => {
      assert.deepEqual(
        await flags(compatRuntime, params, url),
        await flags(coreOracle, params, url),
      );
    });
});

describe('array params without url rules', () => {
  it('keep a `[]` name scalar when its `array` is undefined, as core does', () => {
    const state = {
      name: 'a',
      params: { 'ids[]': { array: undefined, value: null } },
    };

    const core = coreOracle.create(true).stateRegistry.register({ ...state });
    const headless = new UIRouter().stateRegistry.register({ ...state });

    assert.equal(core.params['ids[]'].value('x'), 'x');
    assert.equal(headless.params['ids[]'].value('x'), 'x');
  });

  it('throw until urlRulesPlugin installs, as url types do', () => {
    const router = new UIRouter();

    const state = (name: string) => ({
      name,
      params: { ids: { array: true, value: null } },
    });

    assert.throws(() => router.stateRegistry.register(state('a')), {
      message: "Array parameters need the url rules plugin (param 'ids')",
    });

    // A url's own array param needs no declaration, so it compiles late.
    const early = router.stateRegistry.register({ name: 'c', url: '/:ids[]' });

    router.plugin(urlRulesPlugin);
    assert.deepEqual(early.params['ids[]'].value('x'), ['x']);
    assert.deepEqual(
      router.stateRegistry.register(state('b')).params.ids.value(1),
      [1],
    );
  });
});

const FUZZ_SEEDS = 4000;

// mulberry32, as the url fuzz draws from.
const random = (seed: number) => {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const ITEMS = ['a', '1', '0', '-', '', 'x-y', String.raw`\-`, '/', '%', null];

const RAW = [
  ...['', '-', '--', 'a', '1', '1-0', 'a-b', 'a-', '-a', '~', 'a%2Db'],
  ...[String.raw`a\-b`, String.raw`\-`, String.raw`a\\-b-c`, 'a%5C%2Db-c'],
  ...[String.raw`a\--\-b`, '-\\-\\', 'x%20y-1', '2020-01-02'],
];

const plan = (seed: number) => {
  const next = random(seed);

  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(next() * items.length)];

  const param = (name: string) => {
    const id = `${name}${pick(['', '[]'])}`;
    const type = pick(['', '', ':int', ':bool', ':string', ':.+', ':date']);
    const declared: Params = {};
    const mode = pick([undefined, undefined, true, true, false, 'auto', 1]);

    if (mode !== undefined) declared.array = mode;

    if (next() < 0.4)
      declared.value = pick([null, [], 'a', ['a'], ['a', 'b'], 1, [1], [true]]);

    if (next() < 0.4) declared.squash = pick([true, false, '~', '', 'a-b']);

    return { id, text: `{${id}${type}}`, declared };
  };

  const [path, search] = [param('p'), param('q')];

  const value = () =>
    next() < 0.4
      ? pick([undefined, null, 1, true, ...ITEMS])
      : Array.from({ length: Math.floor(next() * 4) }, () => pick(ITEMS));

  return {
    pattern: `/x/${path.text}/y?${search.text}`,
    params: { [path.id]: path.declared, [search.id]: search.declared },
    checks: Array.from({ length: 6 }, (_, index): Check =>
      index % 2
        ? ['format', { [path.id]: value(), [search.id]: value() }]
        : [
            'exec',
            `/x/${pick(RAW)}/y`,
            {
              [search.id]: pick([
                undefined,
                pick(RAW),
                [pick(RAW)],
                [pick(RAW), pick(RAW)],
              ]),
            },
          ],
    ),
  };
};

const fuzzTrace = (router: CoreRouter, seed: number): string[] => {
  const { pattern, params, checks } = plan(seed);
  const lines = [`${pattern} ${JSON.stringify(params)}`];

  // The runtime quotes a bad default as JSON, where core interpolates it.
  const attempt = (label: string, fn: () => unknown) => {
    try {
      lines.push(`${label} ${JSON.stringify(fn())}`);
    } catch (error) {
      assert.ok(error instanceof Error);
      lines.push(
        `${label} threw ${error.message.replace(/^Default value .* for/, 'Default value for')}`,
      );
    }
  };

  attempt('compile', () => {
    const matcher = compile(router, pattern, params);

    for (const [method, input, search] of checks)
      attempt(`${method} ${JSON.stringify([input, search])}`, () =>
        method === 'exec' ? matcher.exec(input, search) : matcher.format(input),
      );
  });

  return lines;
};

describe(`array params: exec() and format() fuzz (${FUZZ_SEEDS} seeds)`, () => {
  it('match core', () => {
    // SAFETY: compat's router claims core's surface.
    const [core, compat] = [coreOracle, compatRuntime].map(
      (engine) => engine.create(true) as unknown as CoreRouter,
    );

    for (let seed = 1; seed <= FUZZ_SEEDS; seed++)
      assert.deepEqual(
        fuzzTrace(compat, seed),
        fuzzTrace(core, seed),
        `seed ${seed}`,
      );
  });
});
