import assert from 'node:assert/strict';
import { it } from 'node:test';

import { UIRouter } from '../src/index.ts';

// A file of its own: the case needs a process that hasn't loaded compat.

it('compat adds the plugin methods to the routers made after it loads, not before', async () => {
  const methods = ({ transitionService: { _pluginapi } }: UIRouter) =>
    ['_definePathType', '_defineEvent'].filter((name) => name in _pluginapi);

  const before = new UIRouter();
  await import('../src/compat.ts');

  assert.deepEqual(methods(before), []);
  assert.deepEqual(methods(new UIRouter()), [
    '_definePathType',
    '_defineEvent',
  ]);
});
