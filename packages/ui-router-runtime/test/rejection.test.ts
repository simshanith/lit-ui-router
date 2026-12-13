import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// Core's debug strings for TargetState and Transition live on compat.
import '../src/compat.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { Rejection, stringify } from '../src/rejection.ts';
import { UIRouter } from '../src/router.ts';
import { StateRegistry } from '../src/state-tree.ts';
import { TargetState } from '../src/target-state.ts';

// Runtime's compact stringify and toString formatting (#2636 R4b Trim 3):
// intentional tree-shaking divergences from core's AngularJS-era stringify,
// which belongs in compat.

interface Circular {
  n: number;
  self?: Circular;
}

const normalize = (text: string) => text.replaceAll(/\$id: \d+/g, '$id: N');

describe('runtime compact stringify and toString', () => {
  it('formats primitives, objects, and unserializable values without throwing', () => {
    const circular: Circular = { n: 1 };
    circular.self = circular;

    // SAFETY: Object.create(null) has no Object.prototype.toString.
    const bareCircular = Object.assign(Object.create(null) as Circular, {
      n: 1,
    });

    bareCircular.self = bareCircular;

    const throwingJson = {
      toJSON() {
        throw new Error('no json');
      },
    };

    const throwingGetter = Object.defineProperty({}, 'x', {
      enumerable: true,
      get() {
        throw new Error('no read');
      },
    });

    assert.equal(stringify(undefined), 'undefined');
    assert.equal(stringify(null), 'null');
    assert.equal(stringify(0), '0');
    assert.equal(stringify(false), 'false');
    assert.equal(stringify(''), '""');
    assert.equal(stringify('oops'), '"oops"');
    assert.equal(stringify(Symbol('s')), 'Symbol(s)');
    assert.equal(stringify(1n), '[object BigInt]');
    assert.equal(
      stringify({ a: 1, b: undefined, c: null, d: [1, 'x'] }),
      '{"a":1,"c":null,"d":[1,"x"]}',
    );
    // Nested Errors stringify via String(err) rather than collapsing to "{}".
    assert.equal(
      stringify({ cause: new Error('boom') }),
      '{"cause":"Error: boom"}',
    );
    // Top-level functions fall through JSON.stringify (undefined) to String(fn).
    assert.equal(
      stringify(() => 1),
      '() => 1',
    );
    assert.equal(stringify(circular), '[object Object]');
    assert.equal(stringify(bareCircular), '[object Object]');
    assert.equal(stringify(throwingJson), '[object Object]');
    assert.equal(stringify(throwingGetter), '[object Object]');
  });

  it('formats Rejection.toString() compactly and safely across edge-case details', () => {
    const circular: Circular = { n: 1 };
    circular.self = circular;
    // SAFETY: Object.create(null) has no prototype, so no toString method.
    const bare = Object.assign(Object.create(null) as object, { x: 1 });
    const nonCallableToString = { toString: 123 };

    const details: [unknown, string][] = [
      [undefined, 'undefined'],
      [null, 'null'],
      [false, 'false'],
      [0, '0'],
      ['', '""'],
      ['oops', 'oops'],
      [new Error('boom'), 'Error: boom'],
      // Nested Errors keep their message via the Error replacer.
      [{ cause: new Error('boom') }, '{"cause":"Error: boom"}'],
      // Top-level functions invoke Function.prototype.toString directly (printing source, not core's signature trimmer).
      [() => 1, '() => 1'],
      [{ a: 1, b: undefined, c: null }, '{"a":1,"c":null}'],
      [circular, '[object Object]'],
      [bare, '{"x":1}'],
      [nonCallableToString, '{"toString":123}'],
      [{ pending: Promise.resolve(1) }, '{"pending":{}}'],
      [{ fn: () => 1 }, '{}'],
      [
        { injectable: ['dep', (dep: string) => dep] },
        '{"injectable":["dep",null]}',
      ],
    ];

    for (const [detail, expectedDetail] of details)
      assert.equal(
        normalize(Rejection.errored(detail).toString()),
        `Transition Rejection($id: N type: 6, message: The transition errored, detail: ${expectedDetail})`,
      );
  });

  it('formats TargetState.toString() and Transition.toString() / error() safely', () => {
    const registry = new StateRegistry();
    const circular: Circular = { n: 1 };
    circular.self = circular;

    assert.equal(
      new TargetState(registry, 'nope', {
        a: undefined,
        b: null,
        c: ['x', 1],
      }).toString(),
      `'nope'{"b":null,"c":["x",1]}`,
    );
    assert.equal(
      new TargetState(registry, 'nope', { circular }).toString(),
      `'nope'[object Object]`,
    );

    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    router.stateRegistry.register({
      name: 'item',
      url: '/item/{id:int}?{flag:bool}',
    });
    router.stateRegistry.register({
      name: 'named',
      params: {
        id: {
          type: {
            name: 'reject',
            pattern: /.*/,
            is: () => false,
            decode: (value: string) => value,
          },
        },
      },
    });

    const valid = router.transitionService.create(
      router.stateService.getCurrentPath(),
      router.stateService.target('item', { id: 7 }),
    );

    assert.equal(valid.toString(), `Transition#0( ''{} -> 'item'{"id":7} )`);

    const invalid = router.transitionService.create(
      router.stateService.getCurrentPath(),
      router.stateService.target('named', { id: circular }),
    );

    assert.equal(
      invalid.error()?.detail,
      "The following parameter values are not valid for state 'named': [id:[object Object]]",
    );
    assert.equal(
      invalid.toString(),
      `Transition#1( ''{} -> (X) 'named'[object Object] )`,
    );
  });
});
