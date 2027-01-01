import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ParamType, StateDeclaration } from '@uirouter/core';

import * as compat from '../src/compat.ts';

import { compatRuntime, coreOracle, runCoreSpec } from './core-spec-engine.ts';
import type { UnrecordedCase } from './core-spec-engine.ts';

/* oxlint-disable typescript/no-deprecated, anti-slop/no-chained-type-assertions, typescript/no-unsafe-assignment, anti-slop/no-unknown-returns -- param values are core's `any` */

// Function defaults and `replace` configs (#2920): each case runs on core and on compat, and the traces must be equal.

type Params = NonNullable<StateDeclaration['params']>;

const URLS = { config: '/s', path: '/s/:bar', search: '/s?bar' };

/** Reads, writes and matches one param `bar`, counting the default's calls at each step. */
const readsCase = (
  label: string,
  url: string,
  declare: (call: () => number) => Params[string],
  values: readonly unknown[] = ['x', '', null, undefined],
): UnrecordedCase => ({
  label,
  async run({ globals, stateRegistry, stateService, urlService }, trace) {
    let calls = 0;

    const step = async (name: string, read: () => unknown) => {
      const before = calls;
      const results: unknown[] = [];

      try {
        results.push(await read());
      } catch (error) {
        // SAFETY: a rejection carries a detail; any other error reads undefined.
        const { detail } = error as { detail?: unknown };
        results.push('threw', String(detail ?? error));
      }

      trace.log(name, calls - before, ...results);
    };

    await step('register', () => {
      stateRegistry.register({
        name: 's',
        url,
        params: { bar: declare(() => ++calls) },
      });
      stateRegistry.register({ name: 's.child', url: '/child' });
      stateRegistry.register({ name: 'home', url: '/home' });
    });

    const param = stateRegistry.get('s').$$state!().parameter('bar');

    await step('config', () => [
      param.isOptional,
      param.squash,
      param.array,
      param.replace.map(({ from, to }) => [String(from), String(to)]),
    ]);

    for (const value of values) {
      const text = String(value);
      const params = value === undefined ? {} : { bar: value };

      await step(`value ${text}`, () => param.value(value));
      await step(`isDefaultValue ${text}`, () => param.isDefaultValue(value));
      await step(`validates ${text}`, () => param.validates(value));
      await step(`href ${text}`, () => stateService.href('s', params));
      await step(`go ${text}`, async () => {
        await stateService.go('s', params, { inherit: false });

        return [Object.entries(globals.params), urlService.url()];
      });
      await step(`is ${text}`, () => stateService.is('s', params));
      await step('go child', async () => {
        await stateService.go('s.child');

        return Object.entries(globals.params);
      });
      await step(`includes ${text}`, () => stateService.includes('s', params));
      await step('go home', () => stateService.go('home').then(() => null));
    }

    for (const path of ['/s', '/s/', '/s/x', '/s/none', '/s/~', '/s/a'])
      for (const search of [{}, { bar: 'none' }, { bar: ['none', 'x'] }])
        await step(
          `match ${path} ${JSON.stringify(search)}`,
          () => urlService.match({ path, search })?.match,
        );
  },
});

const REPLACE = [{ from: 'none', to: 'swapped' }];

const CASES: UnrecordedCase[] = [
  ...Object.entries(URLS).flatMap(([kind, url]) => [
    readsCase(`a function default, ${kind}`, url, (call) => () => `d${call()}`),
    ...[true, false, '~', ''].map((squash) =>
      readsCase(
        `a function default squashed ${JSON.stringify(squash)}, ${kind}`,
        url,
        (call) => ({
          value: () => {
            call();

            return 'dflt';
          },
          squash,
        }),
        ['dflt', 'x', undefined],
      ),
    ),
    ...[null, undefined, 5].map((value) =>
      readsCase(
        `a function default that returns ${String(value)}, ${kind}`,
        url,
        (call) => () => {
          call();

          return value;
        },
        ['x', undefined],
      ),
    ),
    readsCase(`a function default that throws, ${kind}`, url, (call) => () => {
      call();
      throw new Error('no default');
    }),
    readsCase(
      `an array function default, ${kind}`,
      url,
      (call) => ({ value: () => [String(call()), 'b'], array: true }),
      [['x', 'y'], undefined],
    ),
    readsCase(`a dynamic function default, ${kind}`, url, (call) => ({
      value: () => `d${call()}`,
      dynamic: true,
    })),
    ...[true, false, '~', '', 'none'].map((squash) =>
      readsCase(
        `replace squashed ${JSON.stringify(squash)}, ${kind}`,
        url,
        // A list of its own: core pushes a string squash onto the declared one.
        () => ({ value: 'dflt', replace: [...REPLACE], squash }),
        ['none', 'swapped', 'x', '', null, undefined],
      ),
    ),
    ...Object.entries({
      'one object': REPLACE[0],
      'a string': 'none',
      null: null,
      'no entries': [],
      "'' and null": [
        { from: '', to: 'blank' },
        { from: null, to: 'nil' },
      ],
      undefined: [{ from: undefined, to: 'was' }],
      'a chain': [
        { from: 'none', to: 'x' },
        { from: 'x', to: 'y' },
      ],
      'to the default': [{ from: 'none', to: undefined }],
    }).map(([form, replace]) =>
      readsCase(
        `replace as ${form}, ${kind}`,
        url,
        (call) => ({ value: () => `d${call()}`, replace }),
        ['none', 'x', '', null, undefined],
      ),
    ),
    readsCase(
      `replace on an array param, ${kind}`,
      url,
      () => ({ value: ['a'], array: true, replace: REPLACE }),
      ['none', ['none'], undefined],
    ),
    readsCase(
      `replace on a param with no default, ${kind}`,
      url,
      () => ({ type: 'string', replace: REPLACE }),
      ['none', 'x', '', null],
    ),
  ]),
];

// SAFETY: core's factory takes null for no url type, and types it a ParamType.
const NO_TYPE = null as unknown as ParamType;

/** How an app may hold a state's `params`, past a plain object of plain objects. */
const DECLARATIONS = {
  'a frozen object with a function default': () =>
    Object.freeze({ bar: () => 'x' }),
  'a frozen object with a longhand function default': () =>
    Object.freeze({ bar: { value: () => 'x' } }),
  'a frozen object with a replace list': () =>
    Object.freeze({ bar: { value: 'v', replace: REPLACE } }),
  "a frozen object with another param's function default": () =>
    Object.freeze({ bar: 'x', other: () => 'o' }),
  'an object with a getter': () => ({
    get bar() {
      return () => 'x';
    },
  }),
  'an object that inherits its params': () =>
    // SAFETY: Object.create returns any.
    Object.create({ bar: () => 'x' }) as Params,
  "an object that inherits one param, with another's function default": () =>
    // SAFETY: Object.create returns any.
    Object.assign(Object.create({ bar: 'x' }) as Params, { other: () => 'o' }),
  'replace: undefined': () => ({ bar: { value: 'v', replace: undefined } }),
  'replace: undefined with a function default': () => ({
    bar: { value: () => 'x', replace: undefined },
  }),
  'replace: undefined with no default': () => ({
    bar: { type: 'string', replace: undefined },
  }),
} satisfies Record<string, () => Params>;

const DECLARATION_CASES: UnrecordedCase[] = Object.entries(
  DECLARATIONS,
).flatMap(([label, declare]) => [
  ...Object.entries(URLS).map(
    ([kind, url]) =>
      ({
        label: `params as ${label}, ${kind}`,
        async run({ globals, stateRegistry, stateService }, trace) {
          stateRegistry.register({ name: 's', url, params: declare() });
          trace.log('href', stateService.href('s'));
          trace.log('href none', stateService.href('s', { bar: 'none' }));

          for (const params of [{ bar: 'none' }, {}]) {
            const outcome = await stateService
              .go('s', params, { inherit: false })
              .then(
                () => 'went',
                () => 'rejected',
              );

            trace.log('go', outcome, Object.entries(globals.params));
          }
        },
      }) satisfies UnrecordedCase,
  ),
  {
    label: `params as ${label}, by the param factory`,
    run({ urlMatcherFactory: { paramFactory } }, trace) {
      const state = { name: 's', params: declare() };

      for (const from of ['fromPath', 'fromSearch', 'fromConfig'] as const) {
        const param = paramFactory[from]('bar', NO_TYPE, state);
        const { isOptional, replace } = param;

        trace.log(
          from,
          isOptional,
          replace.map(({ from: old, to }) => [String(old), String(to)]),
          ['none', 'x', '', null, undefined].map((value) =>
            String(param.value(value)),
          ),
        );
      }
    },
  } satisfies UnrecordedCase,
]);

describe('params that declare neither, on ./compat', () => {
  it('keep the matcher the url compiler built', () => {
    const router = new compat.UIRouter();
    router.plugin(compat.memoryLocationPlugin);

    const levelOf = (name: string, params: compat.RawParams) =>
      router.stateRegistry
        .register({ name, url: `/${name}/:bar?q`, params })
        .url!._levels.at(-1)!;

    const plain = levelOf('plain', {
      bar: 'x',
      q: { value: 'y', squash: '~' },
    });

    assert.ok(Object.isFrozen(plain));
    assert.ok(Object.isFrozen(plain.segments));
    assert.ok(Object.isFrozen(plain.pathParams));
    assert.ok(Object.isFrozen(plain.pathParams[0].replace));

    const used = levelOf('used', { bar: () => 'x', q: 'y' });

    assert.equal(used.pathParams[0].defaultValue, 'x');
    assert.equal(
      Object.keys(
        router.stateRegistry.get('used')!.$$state!().params.bar,
      ).includes('_compiled'),
      false,
    );
    assert.ok(Object.isFrozen(used.searchParams[0]));
  });
});

describe('a function default that declares parameters, on ./compat', () => {
  // SAFETY: a function core would call: its $inject names no dependency.
  const annotated = Object.assign((x?: string) => String(x), { $inject: [] });

  for (const [label, value] of Object.entries({
    'an arrow': (x: string) => x,
    'a native function': String,
    'a bound function': String.prototype.concat.bind('x'),
    'an empty $inject': annotated,
  }))
    for (const [kind, url] of Object.entries(URLS))
      it(`throws at register and leaves the state unregistered: ${label}, ${kind}`, () => {
        const router = new compat.UIRouter();
        router.plugin(compat.memoryLocationPlugin);

        const register = (bar: () => string) =>
          router.stateRegistry.register({ name: 's', url, params: { bar } });

        assert.throws(
          // SAFETY: one that declares a parameter, which nothing stops an app from passing.
          () => register(value as () => string),
          {
            message:
              "A function default takes no arguments, as nothing injects them: wrap it, as in () => getDefault() (param 'bar')",
          },
        );
        assert.equal(router.stateRegistry.get('s'), null);

        const { bar } = register(() => value('x')).params;
        assert.equal(bar.value(), value('x'));
      });
});

describe('differential: function defaults and replace configs on ./compat', () => {
  for (const testCase of [...CASES, ...DECLARATION_CASES])
    it(testCase.label, async () => {
      const expected = await runCoreSpec(coreOracle, {
        ...testCase,
        expected: [],
      });

      assert.ok(expected.length > 2);
      assert.ok(!expected.some((line) => line.startsWith('threw')));
      assert.deepEqual(
        await runCoreSpec(compatRuntime, { ...testCase, expected: [] }),
        expected,
      );
    });
});
