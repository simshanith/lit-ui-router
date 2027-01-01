import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { compatTrace } from './trace-ends-compat.ts';
import { coreTrace } from './trace-cases.ts';
import { endsOf, runEndCase, END_CASES } from './trace-ends-cases.ts';

// A process of its own: importing ./compat puts core's toString()s on the shared prototypes.

describe("differential: how ./compat's trace logs a transition's end", () => {
  for (const testCase of END_CASES)
    it(testCase.label, async () => {
      const core = await runEndCase(coreTrace, testCase);

      assert.deepEqual(endsOf(core), testCase.ends);
      assert.deepEqual(await runEndCase(compatTrace, testCase), core);
    });
});
