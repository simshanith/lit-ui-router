import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { coreTrace, runtimeTrace } from './trace-cases.ts';
import { endsOf, runEndCase, END_CASES } from './trace-ends-cases.ts';

// src under production's DEV (test/production-env.ts).

describe("how trace logs a transition's end (production DEV)", () => {
  for (const testCase of END_CASES)
    it(testCase.label, async () => {
      const core = await runEndCase(coreTrace, testCase);

      assert.deepEqual(endsOf(core), testCase.ends);
      assert.deepEqual(await runEndCase(runtimeTrace, testCase), core);
    });
});
