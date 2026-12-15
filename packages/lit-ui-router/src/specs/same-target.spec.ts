import { runInNewContext } from 'node:vm';

import { describe, it, expect } from 'vitest';
import { equals, UIRouter, type RawParams } from '@uirouter/core';

import '../core.js';
import { deepEquals } from '../deep-equals.js';
import { sameTarget } from '../sref-internals.js';

// The runtime entry's deepEquals must agree with @uirouter/core's `equals` on every value arm.

const router = new UIRouter();

router.stateRegistry.register({ name: 'a' });

router.stateRegistry.register({ name: 'b' });

const target = (params: RawParams, name = 'a') =>
  router.stateService.target(name, params);

const when = new Date(2026, 0, 1);

const cases: [string, unknown, unknown][] = [
  ['equal arrays', [1, [2, 3]], [1, [2, 3]]],
  ['arrays of different length', [1, 2], [1, 2, 3]],
  ['arrays with a different member', [1, 2], [1, 3]],
  ['an array and an object', [1], { 0: 1 }],
  ['an object and an array', { 0: 1 }, [1]],
  ['equal dates', when, new Date(when.getTime())],
  ['different dates', when, new Date(when.getTime() + 1)],
  ['a date and its time', when, when.getTime()],
  ['a number and a date', when.getTime(), when],
  ['an object and a date', {}, when],
  ['a date from another realm', runInNewContext('new Date(0)'), new Date(0)],
  ['equal regexps', /a/g, /a/g],
  ['a regexp from another realm', runInNewContext('/a/g'), /a/g],
  [
    'different dates from another realm',
    runInNewContext('new Date(0)'),
    runInNewContext('new Date(1)'),
  ],
  [
    'different regexps from another realm',
    runInNewContext('/a/'),
    runInNewContext('/b/'),
  ],
  ['different regexps', /a/g, /a/i],
  ['an object and a regexp', {}, /a/],
  ['NaN and NaN', Number.NaN, Number.NaN],
  ['null and an object', null, {}],
  [
    'equal nested objects',
    { a: { b: [when] } },
    { a: { b: [new Date(when.getTime())] } },
  ],
  ['objects with an extra key', { a: 1 }, { a: 1, b: 2 }],
  ['an extra key named for an Object.prototype member', {}, { toString: 'x' }],
];

describe('sameTarget', () => {
  it.each(cases)('compares %s as core does', (_name, left, right) => {
    const expected: boolean = equals({ v: left }, { v: right });

    expect(sameTarget(target({ v: left }), target({ v: right }))).toBe(
      expected,
    );
  });

  it('is false for no current target', () => {
    expect(sameTarget(null, target({}))).toBe(false);
  });

  it('is false for another state', () => {
    expect(sameTarget(target({}), target({}, 'b'))).toBe(false);
  });
});

describe('deepEquals', () => {
  it.each(cases)('compares %s as core does', (_name, left, right) => {
    const expected: boolean = equals({ v: left }, { v: right });

    expect(deepEquals({ v: left }, { v: right })).toBe(expected);
  });
});
