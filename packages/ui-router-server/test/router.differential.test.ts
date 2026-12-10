import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ROUTER_ENGINES } from './engine-router.ts';
import { routerCases, runCase } from './router-cases.ts';

// R3 of the #2636 oracle: the StateService, url service, url rules, memory
// location and plugins, each case's trace recorded from @uirouter/core.

for (const engine of ROUTER_ENGINES) {
  describe(`differential: router on ${engine.name}`, () => {
    for (const testCase of routerCases) {
      it(testCase.label, async () => {
        assert.deepEqual(await runCase(engine, testCase), testCase.expected);
      });
    }
  });
}
