import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { urlMatcherFactory } from '../src/url-matcher.ts';
import type {
  CompiledParam,
  ParamType,
  UrlMatcherCompileOptions,
} from '../src/url-matcher.ts';

// Pins what sharing the matcher with ui-router-runtime, which supports array params, publishes here.

const { compile } = urlMatcherFactory();

const KEYS = [
  'defaultValue',
  'id',
  'isOptional',
  'isSearch',
  'raw',
  'replace',
  'split',
  'squash',
  'type',
];

const arrayModeOf = ({ type }: CompiledParam): string | undefined =>
  // SAFETY: the published ParamType leaves $arrayMode out; a scalar type has none.
  (type as ParamType & { readonly $arrayMode?: string }).$arrayMode;

describe('compiled params', () => {
  it('have one shape, whose split is never set', () => {
    const { pathParams, searchParams } = compile(
      '/a/:id/{n:int}?q&{page:int}',
      { params: { page: 1 } },
    );

    for (const param of [...pathParams, ...searchParams]) {
      assert.deepEqual(Object.keys(param).sort(), KEYS, param.id);
      // @ts-expect-error -- split is internal, so the published CompiledParam leaves it out.
      assert.equal(param.split, undefined, param.id);
    }
  });

  it("carry the 'auto' array mode on a search param's type alone", () => {
    const { pathParams, searchParams } = compile('/a/:id?q&one', {
      params: { one: { array: false } },
    });

    assert.deepEqual(pathParams.map(arrayModeOf), [undefined]);
    assert.deepEqual(searchParams.map(arrayModeOf), ['auto', undefined]);
  });
});

describe('array params', () => {
  const cases: [string, UrlMatcherCompileOptions['params']][] = [
    ['/a/:ids', { ids: { array: true } }],
    ['/a?ids', { ids: { array: true } }],
    ['/a/:ids[]', {}],
    ['/a?ids[]', {}],
  ];

  for (const [pattern, params] of cases)
    it(`rejects ${pattern} ${JSON.stringify(params)}`, () => {
      const [id] = /ids(?:\[\])?/.exec(pattern)!;

      assert.throws(() => compile(pattern, { params }), {
        message: `Array parameters are not supported by the standalone matcher (param '${id}' in pattern '${pattern}')`,
      });
    });
});
