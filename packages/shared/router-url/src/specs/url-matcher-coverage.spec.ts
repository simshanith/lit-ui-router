import assert from 'node:assert/strict';
import { describe, it } from 'vitest';

import {
  compare,
  exec,
  format,
  paramValidates,
  paramValue,
  urlMatcherFactory,
  type ParamType,
} from '../url-matcher.ts';

// Paths the server's differential suites reached before the matcher moved here.
const { compile } = urlMatcherFactory();

const csv: ParamType = {
  name: 'csv',
  pattern: /[^/]*/,
  is: (val) => Array.isArray(val),
  decode: (val) => val.split('-'),
  encode: (val) => (Array.isArray(val) ? val.map(String) : null),
};

describe('built-in types', () => {
  it('reads and writes bool params', () => {
    const matcher = compile('/x/{on:bool}');

    assert.deepEqual(exec(matcher, '/x/1'), { on: true });
    assert.deepEqual(exec(matcher, '/x/0'), { on: false });
    assert.equal(format(matcher, { on: true }), '/x/1');
  });

  it('reads and writes date params', () => {
    const matcher = compile('/x/{day:date}');
    const day = exec(matcher, '/x/2026-02-03')?.day;

    assert.ok(day instanceof Date);
    assert.equal(day.getMonth(), 1);
    assert.equal(format(matcher, { day }), '/x/2026-02-03');
  });

  it('encodes a non-date as nothing', () => {
    const [param] = compile('/x/{day:date}').pathParams;

    assert.ok(param);
    assert.equal(param.type.encode?.('2026-02-03'), undefined);
  });

  it('checks string values with the string type', () => {
    const [param] = compile('/x/:id').pathParams;

    assert.ok(param);
    assert.equal(paramValidates(param, 'a'), true);
  });
});

describe('param errors', () => {
  it('rejects an invalid param name', () => {
    assert.throws(() => compile('/x/:a]'), /Invalid parameter name/);
  });

  it('rejects a declared type on an inline-typed param', () => {
    assert.throws(
      () => compile('/x/{id:int}', { params: { id: { type: 'bool' } } }),
      /two type configurations/,
    );
  });

  it('rejects a default value its type does not accept', () => {
    const matcher = compile('/x/{id:int}', {
      params: { id: { value: 'nope' } },
    });

    assert.throws(
      () => exec(matcher, '/x/'),
      /is not an instance of ParamType/,
    );
  });
});

describe('squash and search values', () => {
  it('reads a squash string as the default', () => {
    const matcher = compile('/x/:id', {
      params: { id: { value: 'home', squash: '~' } },
    });

    assert.deepEqual(exec(matcher, '/x/~'), { id: 'home' });
  });

  it('compares search values as arrays', () => {
    const [param] = compile('/x?tag').searchParams;

    assert.ok(param);
    assert.equal(param.type.is(['a', 'b']), true);
    assert.equal(param.type.equals?.(['a'], ['a']), true);
    assert.equal(param.type.equals?.(['a'], ['a', 'b']), false);
  });

  it('omits a search param whose value is an empty list', () => {
    assert.equal(format(compile('/x?tag'), { tag: [] }), '/x');
  });

  it('joins a path value its type encodes as a list with dashes', () => {
    const matcher = compile('/x/:ids', { params: { ids: { type: csv } } });

    assert.equal(format(matcher, { ids: ['a-1', 'b'] }), '/x/a%5C%2D1-b');
  });

  it('decodes each search value with the scalar type', () => {
    const [param] = compile('/x?{n:int}').searchParams;

    assert.ok(param);
    assert.deepEqual(param.type.decode('4'), 4);
  });

  it('rewrites an empty value to the default', () => {
    const [param] = compile('/x/:id', {
      params: { id: { value: 'home' } },
    }).pathParams;

    assert.ok(param);
    assert.equal(paramValue(param, ''), 'home');
  });

  it('leaves out a path value its type encodes as nothing', () => {
    const blank: ParamType = { ...csv, is: () => true, encode: () => null };
    const matcher = compile('/x/:id', { params: { id: { type: blank } } });

    assert.equal(format(matcher, { id: 'a' }), '/x/');
  });

  it('reads search values from own keys', () => {
    assert.deepEqual(exec(compile('/x?q'), '/x', { q: 'a' }), { q: 'a' });
  });

  it('keeps the hash it is given', () => {
    assert.deepEqual(exec(compile('/x'), '/x', {}, 'top'), { '#': 'top' });
  });
});

describe('compare', () => {
  it('ranks two matchers of the same pattern equal', () => {
    assert.equal(compare(compile('/a/:id'), compile('/a/:id')), 0);
  });

  it('ranks a static segment ahead of a param', () => {
    assert.ok(compare(compile('/a'), compile('/:id')) < 0);
  });
});
