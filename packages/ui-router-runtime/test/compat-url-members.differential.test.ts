import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type {
  Param,
  ParamType,
  StateDeclaration,
  UIRouter as CoreRouter,
  UrlMatcher as CoreUrlMatcher,
} from '@uirouter/core';

import * as compat from '../src/compat.ts';
import { UrlMatcher } from '../src/url-matcher-factory.ts';

import { compatRuntime, coreOracle, runCoreSpec } from './core-spec-engine.ts';
import type { CoreSpecEngine, UnrecordedCase } from './core-spec-engine.ts';
import type { CaseTrace, RouterUnderTest } from './engine-router.ts';

/* oxlint-disable typescript/no-deprecated, anti-slop/no-unknown-parameters, typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-return, anti-slop/no-unsafe-dictionary-type, anti-slop/no-chained-type-assertions -- the cases are written against core's types: its `any` values and its deprecated `urlMatcherFactory` */

// The url members compat adds to match core (#2924): each case runs on core and on compat, and the traces must be equal.

type Params = Record<string, unknown>;

/** A param by what both engines name alike; core's `location` is an enum. */
const summary = (param: Param | null) =>
  param && {
    id: param.id,
    type: param.type.name,
    config: ['config', 2].includes(param.location),
    search: param.isSearch(),
    optional: param.isOptional,
    dynamic: param.dynamic,
    raw: param.raw,
    inherit: param.inherit,
    squash: param.squash,
    array: param.array,
    replace: param.replace.map(({ from, to }) => [from, String(to)]),
  };

const DAY = new Date(2026, 1, 3);

const VALUES: readonly unknown[] = [
  undefined,
  null,
  '',
  '0',
  '1',
  'a',
  0,
  1,
  Number.NaN,
  true,
  false,
  DAY,
  new Date(2026, 1, 3, 12),
  new Date(2026, 1, 4),
  [],
  ['1'],
  [1, 2],
  ['1', '2'],
  { a: 1 },
  { a: 1 },
];

/** Every pair of values, and whether the type calls them equal or throws. */
const comparePairs = (trace: CaseTrace, label: string, type: ParamType) => {
  VALUES.forEach((left, row) => {
    VALUES.forEach((right, column) => {
      trace.attempt(`${label} ${row} ${column}`, () =>
        type.equals(left, right),
      );
    });
  });
};

const BUILT_INS = [
  'string',
  'path',
  'query',
  'hash',
  'int',
  'bool',
  'date',
  'json',
  'any',
];

const TREE = [
  {
    name: 'user',
    url: '/user/{id:int}?tab&{on:bool}',
    params: { id: 1, note: 'n' },
  },
  {
    name: 'user.post',
    url: '/post/{slug:[a-z]+}/{ids[]:int}?{tab:int}',
    params: { slug: { value: 'x', squash: true } },
  },
  { name: 'user.nav', params: { only: null } },
  { name: 'user.nav.leaf', url: '/leaf/:leaf' },
  { name: 'user.top', url: '^/top/:id?q' },
] satisfies StateDeclaration[];

// SAFETY: core's registry puts $$state() on every declaration it registers.
const stateOf = ({ stateRegistry }: CoreRouter, name: string) =>
  stateRegistry.get(name).$$state!();

const CASES: readonly UnrecordedCase[] = [
  {
    label: 'UrlMatcher#parameter() finds own, inherited and search params',
    states: TREE,
    run(router, trace) {
      const { stateRegistry, urlMatcherFactory } = router;
      const ids = ['id', 'tab', 'on', 'slug', 'ids[]', 'leaf', 'q', 'note'];

      for (const { name } of TREE) {
        const state = stateOf(router, name);
        const { url } = state;

        if (!url) continue;

        for (const id of [...ids, 'only', '#', 'toString', '']) {
          trace.log(`${name} ${id}`, summary(url.parameter(id)));

          for (const inherit of [true, false, undefined])
            trace.log(
              `${name} ${id} ${inherit}`,
              summary(url.parameter(id, { inherit })),
            );

          const found = url.parameter(id);
          trace.log(
            'same object',
            found === null || url.parameters().includes(found),
            found === null || state.params[id] === found,
          );
        }
      }

      const { url } = stateRegistry.root();
      trace.log('root', url.parameter('#'), url.parameter('id'));

      const matcher = urlMatcherFactory
        .compile('/a/:x?y')
        .append(urlMatcherFactory.compile('/b/:x?z'));

      for (const id of ['x', 'y', 'z', 'none'])
        trace.log(
          id,
          summary(matcher.parameter(id)),
          summary(matcher.parameter(id, { inherit: false })),
          matcher.parameters().findIndex((p) => p === matcher.parameter(id)),
        );
    },
  },
  {
    label:
      'urlRuleFactory.compile() compiles a pattern, its other arguments unread',
    run({ urlService }, trace) {
      const { urlRuleFactory } = urlService.rules;
      urlService.config.strictMode(false);

      // SAFETY: core's untyped callers can pass more than the pattern.
      const compile =
        urlRuleFactory.compile.bind<
          (
            pattern: string,
            config?: { strict: boolean; params: Params },
          ) => CoreUrlMatcher
        >(urlRuleFactory);

      const matcher = compile('/foo/{id:int}?q', {
        strict: true,
        params: { id: 5 },
      });

      trace.log('pattern', String(matcher), matcher.parameters().map(summary));
      trace.log('exec', matcher.exec('/foo/1/'), matcher.exec('/foo/x'));
      trace.log('format', matcher.format({ id: 2, q: 'z' }));
      trace.log(
        'rule',
        urlRuleFactory.create(matcher).type,
        urlRuleFactory.fromUrlMatcher(matcher, '/bar').urlMatcher === matcher,
      );
      trace.attempt('bad', () => compile('/foo/:id/:id').format({}));
    },
  },
  ...BUILT_INS.map((name): UnrecordedCase => ({
    label: `the ${name} type's equals()`,
    run({ urlMatcherFactory, urlService }, trace) {
      const type = urlService.config.type(name);
      comparePairs(trace, name, type);
      trace.log('one type', type === urlMatcherFactory.type(name));
      trace.log('own', Object.hasOwn(type, 'equals'));
    },
  })),
  {
    label: "date's equals() throws on null, as core's",
    run({ urlService }, trace) {
      const { equals } = urlService.config.type('date');
      trace.attempt('null', () => equals(null, DAY));
      trace.attempt('undefined', () => equals(DAY, undefined));
    },
  },
  {
    label: "every state param's type has equals(), the root's `#` included",
    states: TREE,
    run(router, trace) {
      const { stateRegistry, urlService } = router;

      for (const { name } of TREE)
        for (const { id, type } of stateOf(router, name).parameters()) {
          trace.log(`${name} ${id}`, type.name);
          comparePairs(trace, `${name} ${id}`, type);
        }

      const { params } = stateRegistry.root();
      trace.log('hash', params['#'].type === urlService.config.type('hash'));
      trace.log(
        'int',
        stateOf(router, 'user').params.id.type ===
          urlService.config.type('int'),
      );
    },
  },
  {
    label: 'a built-in type can still be replaced once, from a copy of itself',
    run({ urlService, urlMatcherFactory }, trace) {
      const { config } = urlService;
      const path: ParamType = config.type('path');

      // A copy of its own properties, as an app patches one type.
      const upper: ParamType = Object.assign({}, path, {
        encode: (value: string) => value.toUpperCase(),
      });

      config.type('path', upper);
      const matcher = urlMatcherFactory.compile('/:id/{in:[a-z]+}');
      trace.log('format', matcher.format({ id: 'a', in: 'b' }));
      comparePairs(trace, 'path', matcher.parameter('id').type);
      comparePairs(trace, 'inline', matcher.parameter('in').type);
      trace.attempt('again', () => config.type('path', upper) === config);
    },
  },
  {
    label: "a type registered without equals() gets core's",
    run({ stateRegistry, urlService }, trace) {
      const { config } = urlService;
      const loose = { encode: String, decode: String, is: () => true };
      const strict = { ...loose, equals: Object.is };
      // SAFETY: core fills in what a definition leaves out, though its type requires every member.
      const partial = loose as unknown as ParamType;
      trace.log('chains', config.type('loose', partial) === config);
      config.type('strict', strict);
      stateRegistry.register({ name: 'a', url: '/{x:loose}?{y:strict}' });

      for (const id of ['x', 'y'])
        comparePairs(
          trace,
          id,
          stateRegistry.get('a').$$state!().params[id].type,
        );

      trace.log('definition', Object.keys(loose));
      const kept: ParamType = config.type('strict');
      trace.log('kept', kept.equals === strict.equals);
      trace.attempt('twice', () => config.type('loose', partial) === config);
      trace.log('missing', config.type('nope'));
    },
  },
  {
    label: 'paramFactory.fromConfig() builds config params',
    run({ urlMatcherFactory, urlService }, trace) {
      const { paramFactory } = urlMatcherFactory;
      const { config } = urlService;
      config.type('flag', {
        encode: String,
        decode: Boolean,
        is: () => true,
        equals: Object.is,
        dynamic: true,
        raw: true,
      });

      const declarations = {
        none: undefined,
        shorthand: 'x',
        nothing: null,
        object: { a: 1 },
        typed: { type: 'int' },
        defaulted: { type: 'int', value: 5 },
        wrong: { type: 'int', value: 'x' },
        flag: { type: 'flag' },
        list: { array: true, value: ['a'] },
        ints: { array: true, type: 'int' },
        auto: { array: 'auto' },
        'suffix[]': { value: ['b'] },
        'plain[]': { array: false, value: 'b' },
        squashed: { value: 'x', squash: '~' },
        dropped: { value: 'x', squash: true },
        required: { squash: true, type: 'string' },
        badSquash: { value: 'x', squash: 5 },
        raw: { raw: true, type: 'string' },
        still: { dynamic: false },
        kept: { value: 1, inherit: false },
      };

      const owners: Params[] = [
        {},
        { dynamic: true },
        { reloadOnSearch: false },
      ];

      // SAFETY: core takes null for a url that names no type.
      const untyped = null as unknown as ParamType;
      const types = [null, 'string', 'int', 'any', 'hash'];

      const build = () => {
        for (const id of Object.keys(declarations))
          for (const owner of owners)
            for (const name of types)
              trace.attempt(`${id} ${JSON.stringify(owner)} ${name}`, () => {
                const type: ParamType = name ? config.type(name) : untyped;

                const param = paramFactory.fromConfig(id, type, {
                  ...owner,
                  params: declarations,
                });

                const read = (input: unknown) => {
                  try {
                    return [
                      param.value(input),
                      param.validates(input),
                      param.isDefaultValue(input),
                    ];
                  } catch (error) {
                    return String(error);
                  }
                };

                return [
                  summary(param),
                  String(param),
                  ...[undefined, null, '', '~', '7', 7, ['1', '2']].map(read),
                ];
              });
      };

      build();
      config.defaultSquashPolicy('-');
      build();

      trace.log(
        'no params',
        summary(paramFactory.fromConfig('id', untyped, {})),
      );
      trace.log(
        'as a state builds it',
        summary(
          paramFactory.fromConfig('id', untyped, {
            name: 'a',
            params: { id: 'x' },
          }),
        ),
      );
    },
  },
];

const lateLocation: CoreSpecEngine = {
  ...compatRuntime,
  name: 'runtime (./compat, location after states)',
  create() {
    const router = new compat.UIRouter();

    for (const state of TREE)
      // SAFETY: the declarations hold nothing core's type and the runtime's disagree on.
      router.stateRegistry.register({ ...state } as compat.StateDeclaration);

    router.plugin(compat.memoryLocationPlugin, { html5Mode: true });

    // SAFETY: compat's memory location sets urlService, its rules and the matcher factory.
    return router as RouterUnderTest;
  },
};

const traceOf = (engine: CoreSpecEngine, testCase: UnrecordedCase) =>
  runCoreSpec(engine, { ...testCase, expected: [] });

describe('differential: the url members compat adds', () => {
  for (const testCase of CASES)
    it(testCase.label, async () => {
      const expected = await traceOf(coreOracle, testCase);
      assert.ok(expected.length > 1);
      assert.ok(!expected.some((line) => line.startsWith('threw')), 'core ran');
      assert.deepEqual(await traceOf(compatRuntime, testCase), expected);
    });

  for (const testCase of CASES.filter(({ states }) => states))
    it(`${testCase.label}, for states registered before the location`, async () => {
      assert.deepEqual(
        await traceOf(lateLocation, { ...testCase, states: [] }),
        await traceOf(coreOracle, testCase),
      );
    });
});

describe('the url members compat adds', () => {
  // SAFETY: compat claims core's surface, which the cases check.
  const coreTyped = (router: compat.UIRouter) =>
    router as unknown as CoreRouter;

  it('leaves the shared built-in types and other routers alone', () => {
    const plain = new compat.UIRouter();
    plain.plugin(compat.urlRulesPlugin);
    compatRuntime.create(true);
    const type = plain.urlMatcherFactory!.type('int')!;

    assert.equal(type.equals, undefined);
    assert.equal('compile' in plain.urlService!.rules!.urlRuleFactory, false);
  });

  it("leave an app's own type object alone, frozen or not, when the location installs late", () => {
    const router = new compat.UIRouter();
    router.plugin(compat.urlRulesPlugin);
    const factory = router.urlMatcherFactory!;
    const string = factory.type('string')!;

    // SAFETY: each inherits a built-in type's members.
    const derived = [
      Object.create(string, { name: { value: 'derived' } }),
      Object.freeze(Object.create(string, { pattern: { value: /a/ } })),
      Object.freeze(
        Object.create(string, { pattern: { value: /a/, enumerable: true } }),
      ),
      Object.create(string, {
        name: { value: 'mine', enumerable: true },
        pattern: { value: /a/, enumerable: true },
      }),
    ] as compat.Param['type'][];

    derived.forEach((type, index) => {
      router.stateRegistry.register({
        name: `s${index}`,
        url: '/{inline:[a-z]+}',
        params: { own: { type } },
      });
    });
    router.plugin(compat.memoryLocationPlugin);

    derived.forEach((type, index) => {
      const { params } = router.stateRegistry.get(`s${index}`)!.$$state!();
      assert.equal(Object.getPrototypeOf(type), string);
      assert.equal(type.equals, undefined);
      assert.equal(params.own.equals('1', 1), true);

      // One whose only own key is `pattern` can't be told from an inline regexp's type, which is replaced.
      if (index !== 2) assert.equal(params.own.type, type);

      assert.equal(params.inline.type.equals?.('1', 1), true);
      assert.equal(params.inline.type.pattern.source, '[a-z]+');
      assert.equal(params.inline.validates('1'), false);
    });
  });

  it("keep an app's own compile() and parameter() through a second install", (t) => {
    const router = new compat.UIRouter();
    router.plugin(compat.memoryLocationPlugin);
    const { urlRuleFactory } = router.urlService!.rules!;
    const compile = () => router.urlMatcherFactory!.compile('/mine');
    urlRuleFactory.compile = compile;
    const { parameter } = UrlMatcher.prototype;
    t.after(() => {
      UrlMatcher.prototype.parameter = parameter;
    });
    const mine = () => null;
    UrlMatcher.prototype.parameter = mine;
    router.plugin(compat.memoryLocationPlugin);

    assert.equal(urlRuleFactory.compile, compile);
    assert.equal(UrlMatcher.prototype.parameter, mine);
  });

  it('are there again after the url rules are disposed and the location installed again', () => {
    const router = new compat.UIRouter();
    router.plugin(compat.memoryLocationPlugin);
    const { urlMatcherFactory } = coreTyped(router);
    const { fromConfig } = urlMatcherFactory.paramFactory;
    const int: ParamType = urlMatcherFactory.type('int');
    router.dispose(router.getPlugin('runtime.urlRules'));
    router.plugin(compat.memoryLocationPlugin);

    const { rules } = coreTyped(router).urlService;
    assert.equal(
      rules.urlRuleFactory.compile('/a/:id').format({ id: 1 }),
      '/a/1',
    );
    assert.equal(urlMatcherFactory.paramFactory.fromConfig, fromConfig);
    assert.equal(urlMatcherFactory.type('int'), int);
  });
});
