import { Rejection, stringify as coreStringify } from '@uirouter/core';
import { describe, expect, it } from 'vitest';

import { stringify } from '../stringify.js';

class Plate {
  constructor(readonly id: string) {}

  toString(): string {
    return `plate "${this.id}"`;
  }
}

const circular = { name: 'loop' };

Object.assign(circular, { self: circular });

const renamed = function () {};

// The transform drops the space core's `function (` match needs.
renamed.toString = () => 'function () {}';

const shared = { once: true };

const cases: [label: string, value: unknown][] = [
  ['undefined', undefined],
  ['null', null],
  ['a string', 'the served part pair is gone'],
  ['a quoted string', 'say "hi" \\ bye'],
  ['a number', 7],
  ['NaN', Number.NaN],
  ['a boolean', false],
  ['an object', { a: 1, b: undefined, c: null, d: { e: [1, 'x'] } }],
  ['a bare object', Object.create(null)],
  ['a circular object', circular],
  ['a repeated object', [shared, shared]],
  ['an instance', new Plate('7B')],
  ['an instance in an object', { plate: new Plate('7B') }],
  ['a date', new Date(0)],
  ['an error', new Error('gone')],
  ['a promise', Promise.resolve(1)],
  ['a thenable', { then: () => undefined }],
  ['a rejection', Rejection.aborted('stopped')],
  ['an arrow', (a: number) => a],
  [
    'a named function',
    function named(a: number) {
      return a;
    },
  ],
  ['a class', Plate],
  ['a renamed anonymous function', renamed],
  ['an injectable array', ['dep', (dep: string) => dep]],
  ['an array of functions', [() => 1, () => 2]],
  ['an empty array', []],
  ['a map', new Map([['a', 1]])],
];

describe('stringify', () => {
  it.each(cases)('prints %s as core does', (_label, value) => {
    expect(stringify(value)).toBe(coreStringify(value));
  });
});
