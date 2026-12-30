import assert from 'node:assert/strict';
import { it } from 'node:test';

import { UIRouter } from '../src/index.ts';

// A file of its own: the case needs a process that hasn't loaded compat.

it('compat adds the plugin methods to the routers made after it loads, not before, and takes the params the root refuses', async () => {
  const methods = ({ transitionService: { _pluginapi } }: UIRouter) =>
    ['_definePathType', '_defineEvent'].filter((name) => name in _pluginapi);

  const before = new UIRouter();

  const early = before.stateRegistry.register({
    name: 's',
    params: { p: 'x' },
  });

  for (const p of [() => 'x', { value: 'x', replace: [] }]) {
    assert.throws(
      () => before.stateRegistry.register({ name: 'refused', params: { p } }),
      {
        message:
          "Function defaults and 'replace' configs need ui-router-runtime/compat (param 'p')",
      },
    );
    assert.equal(before.stateRegistry.get('refused'), null);
  }

  await import('../src/compat.ts');

  assert.deepEqual(methods(before), []);
  assert.equal(early.params.p.replace.length, 2);

  const late = before.stateRegistry.register({
    name: 'late',
    params: { p: () => 'x' },
  });

  assert.equal(late.params.p.value(), 'x');
  assert.deepEqual(methods(new UIRouter()), [
    '_definePathType',
    '_defineEvent',
  ]);
});
