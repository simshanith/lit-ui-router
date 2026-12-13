import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isRejectionPromise, Rejection } from '../src/rejection.ts';
import { StateObject } from '../src/state-tree.ts';
import { isTargetStateDef, TargetState } from '../src/target-state.ts';

// The root entry leaves core's members off its classes (#2636 C7, C8); ./compat puts them back on the same classes.
describe('./compat', () => {
  it('adds the members core has and the root entry leaves out', async () => {
    assert.equal(Object.hasOwn(TargetState, 'isDef'), false);
    assert.equal(Object.hasOwn(Rejection, 'isRejectionPromise'), false);
    assert.equal('parameters' in StateObject.prototype, false);
    assert.equal('parameter' in StateObject.prototype, false);

    await import('../src/compat.ts');

    assert.equal(TargetState.isDef, isTargetStateDef);
    assert.equal(Rejection.isRejectionPromise, isRejectionPromise);
    assert.equal(
      Object.getOwnPropertyDescriptor(TargetState, 'isDef')?.enumerable,
      false,
    );
    assert.ok(Object.hasOwn(StateObject.prototype, 'parameters'));
    assert.ok(Object.hasOwn(StateObject.prototype, 'parameter'));
    assert.deepEqual(Object.keys(StateObject.prototype), []);
  });
});
