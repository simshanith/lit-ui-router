import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { StateDeclaration } from '@uirouter/core';

import * as compat from '../src/compat.ts';

import { compatRuntime, coreOracle, runCoreSpec } from './core-spec-engine.ts';
import type { UnrecordedCase } from './core-spec-engine.ts';

/* oxlint-disable typescript/no-unsafe-assignment, anti-slop/no-unknown-returns -- param values are core's `any` */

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
    assert.ok(Object.isFrozen(plain.pathParams));

    const used = levelOf('used', { bar: () => 'x', q: 'y' });

    assert.equal(used.pathParams[0].defaultValue, 'x');
    assert.ok(Object.isFrozen(used.searchParams[0]));
  });
});

describe('differential: function defaults and replace configs on ./compat', () => {
  for (const testCase of CASES)
    it(testCase.label, async () => {
      const expected = await runCoreSpec(coreOracle, {
        ...testCase,
        expected: [],
      });

      assert.ok(expected.length > 20);
      assert.deepEqual(
        await runCoreSpec(compatRuntime, { ...testCase, expected: [] }),
        expected,
      );
    });
});
