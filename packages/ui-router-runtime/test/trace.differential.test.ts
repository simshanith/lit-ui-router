import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  coreTrace,
  runtimeTrace,
  runTraceCase,
  TRACE_CASES,
} from './trace-cases.ts';

// Each case's console lines, as @uirouter/core 6.1.2 writes them. A case's
// `runtime` pins the plugin's own lines beside core's and says why they differ.

describe(`differential: trace on ${coreTrace.name}`, () => {
  for (const testCase of TRACE_CASES)
    it(testCase.label, async () => {
      assert.deepEqual(
        await runTraceCase(coreTrace, testCase),
        testCase.expected,
      );
    });
});

describe(`differential: trace on ${runtimeTrace.name}`, () => {
  for (const testCase of TRACE_CASES) {
    const { expected, label, runtime } = testCase;

    it(runtime ? `${label} (differs: ${runtime.why})` : label, async () => {
      const actual = await runTraceCase(runtimeTrace, testCase);

      if (runtime)
        assert.notDeepEqual(
          actual,
          expected,
          "matches core now: drop the case's `runtime`",
        );

      assert.deepEqual(actual, runtime?.lines ?? expected);
    });
  }
});
