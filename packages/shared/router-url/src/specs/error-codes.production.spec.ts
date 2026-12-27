import assert from 'node:assert/strict';
import { describe, it, vi } from 'vitest';

import type { ParamType } from '../url-matcher.ts';

// The matcher as ui-router-runtime's production emit defines it: each guarded
// site throws its short code. Each module reads ERROR_CODES once, as it loads, so
// the stub precedes the import; vitest isolates this file's module graph.
vi.stubEnv('ERROR_CODES', 'true');

const { exec, urlMatcherFactory } = await import('../url-matcher.ts');

const { arrayType, builtinTypes } = await import('../url-format.ts');

const { compile } = urlMatcherFactory();

const upper: ParamType = {
  name: 'upper',
  pattern: /[A-Z]+/,
  is: () => true,
  encode: String,
  decode: String,
};

// SAFETY: an ill-typed policy on purpose, past the types the matcher validates at runtime.
// oxlint-disable-next-line anti-slop/no-chained-type-assertions -- deliberately ill-typed policy exercises the runtime check
const badPolicy = 5 as unknown as boolean;

describe('short codes (runtime production emit)', () => {
  it('throws each matcher code', () => {
    const cases: [() => void, string][] = [
      [
        () =>
          compile('/a/:x', {
            params: { x: { value: 'v', squash: badPolicy } },
          }),
        'UIR30',
      ],
      [
        () =>
          exec(
            compile('/x/{id:int}', { params: { id: { value: 'nope' } } }),
            '/x/',
          ),
        'UIR31 id',
      ],
      [() => compile('/a/{x:json}'), 'UIR32 json'],
      [
        () => compile('/x/{id:int}', { params: { id: { type: 'bool' } } }),
        'UIR33 id',
      ],
      [
        () => compile('/a/:x', { params: { x: { type: 'uuid' } } }),
        'UIR34 uuid x',
      ],
      [() => compile('/a/{ids[]}'), 'UIR35 ids[]'],
      [
        () =>
          compile('/a/:id', { params: { id: { value: 'x', replace: [] } } }),
        'UIR36 id',
      ],
      [
        () => compile('/a/:id', { params: { id: { value: () => 'x' } } }),
        'UIR37 id',
      ],
      [() => compile('/x/:a]'), 'UIR38 a]'],
      [() => compile('/a/:x/{x}'), 'UIR39 x'],
      [() => exec(compile('/u/{id:(a|b)}'), '/u/a'), 'UIR40'],
      [() => urlMatcherFactory({ types: { shout: upper } }), 'UIR41 shout'],
      [() => urlMatcherFactory({ defaultSquashPolicy: badPolicy }), 'UIR42'],
      [() => arrayType(builtinTypes.path, 'auto'), 'UIR49'],
    ];

    for (const [run, message] of cases) assert.throws(run, { message });
  });
});
