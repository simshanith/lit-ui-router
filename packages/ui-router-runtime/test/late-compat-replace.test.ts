import assert from 'node:assert/strict';
import { it } from 'node:test';

import { coreRouter } from '@tools/router-oracle/core-router';

import { UIRouter } from '../src/index.ts';
import { memoryLocationPlugin } from '../src/location-memory.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';

// A file of its own: the case needs a process that hasn't loaded compat.

it("Param#replace lists core's entries for the params of a state registered before compat loads", async () => {
  const declaration = () => ({
    name: 's',
    url: '/s/:required/:optional/{list:string}?search&squashed',
    params: {
      optional: 'x',
      list: { array: true },
      squashed: { value: 'x', squash: '~' },
      config: { type: 'string' },
      configList: { type: 'string', array: true },
    },
  });

  const router = new UIRouter();
  router.plugin(memoryLocationPlugin);
  router.plugin(urlRulesPlugin);
  const early = router.stateRegistry.register(declaration());

  await import('../src/compat.ts');

  const core = coreRouter().stateRegistry.register(declaration());

  const replaceOf = (params: Record<string, { replace: unknown }>) =>
    Object.fromEntries(
      Object.entries(params).map(([id, { replace }]) => [id, replace]),
    );

  const expected = replaceOf(core.params);

  // An empty value stays '' for a required param, and is absent for a required array.
  assert.deepEqual(expected.required, [
    { from: '', to: '' },
    { from: null, to: '' },
  ]);
  assert.deepEqual(expected.configList, [
    { from: '', to: undefined },
    { from: null, to: undefined },
  ]);
  assert.deepEqual(replaceOf(early.params), expected);
});
