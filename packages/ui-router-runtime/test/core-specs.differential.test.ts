import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { compatRuntime, coreOracle, runCoreSpec } from './core-spec-engine.ts';
import { resolveSpecs } from './core-spec-resolve.ts';
import { stateSpecs } from './core-spec-state.ts';
import { stickySpecs } from './core-spec-sticky.ts';
import { transitionSpecs } from './core-spec-transition.ts';
import { unsupportedSpecs } from './core-spec-unsupported.ts';
import { urlSpecs } from './core-spec-url.ts';
import { routerCases, runCase } from './router-cases.ts';

// The core parity half of the #2636 oracle: scenarios ported from
// @uirouter/core's test/*Spec.ts, titled as upstream titles them. A case that
// `diverges` pins the runtime's trace beside core's and names its issue or reason.

const SPECS = [
  ...stateSpecs,
  ...transitionSpecs,
  ...resolveSpecs,
  ...urlSpecs,
  ...unsupportedSpecs,
  ...stickySpecs,
];

for (const { spec, cases } of SPECS) {
  describe(`differential: core's ${spec} on ${coreOracle.name}`, () => {
    for (const testCase of cases)
      it(testCase.label, async () => {
        assert.deepEqual(
          await runCoreSpec(coreOracle, testCase),
          testCase.expected,
        );
      });
  });

  describe(`differential: core's ${spec} on ${compatRuntime.name}`, () => {
    for (const testCase of cases) {
      const { diverges, expected, label } = testCase;

      it(
        diverges ? `${label} (diverges: ${diverges.why})` : label,
        async () => {
          const actual = await runCoreSpec(compatRuntime, testCase);

          if (diverges)
            assert.notDeepEqual(
              actual,
              expected,
              `matches core now: drop its \`diverges\` (${diverges.why})`,
            );

          assert.deepEqual(actual, diverges?.trace ?? expected);
        },
      );
    }
  });
}

describe(`differential: router on ${compatRuntime.name}`, () => {
  for (const testCase of routerCases)
    it(testCase.label, async () => {
      assert.deepEqual(
        await runCase(compatRuntime, testCase),
        testCase.expected,
      );
    });
});
