// A hook with a criterion set to undefined, on createHeadlessRouter's router: it ends as on core, which throws for it. test:published-runtime runs this file on the published floor.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import type { Case, Outcome } from './fixtures/undefined-criteria.ts';

const ERROR = "Cannot read properties of undefined (reading 'length')";

const { stdout, stderr, status } = spawnSync(
  process.execPath,
  [
    ...process.execArgv.filter((arg) => !arg.startsWith('--test')),
    fileURLToPath(new URL('fixtures/undefined-criteria.ts', import.meta.url)),
  ],
  { encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined } },
);

assert.equal(status, 0, stderr);

// SAFETY: the fixture prints its cases, whose type it exports.
const cases = JSON.parse(stdout) as Case[];

const threw = ({ visits }: Outcome) =>
  visits.some((visit) => Object.values(visit).includes(ERROR));

const enteredNothing = ({ visits }: Outcome) =>
  visits.every(({ current }) => current === '');

const only = (hooks: string[], keys: string[]) =>
  cases.filter(({ hook, key }) => hooks.includes(hook) && keys.includes(key));

describe('a hook with a criterion set to undefined', () => {
  for (const { hook, key, when, core, runtime } of cases)
    if (hook !== 'onError')
      it(`ends as on core: ${hook}, ${key}, registered ${when}`, () => {
        assert.deepEqual(runtime, core);
      });

  it('enters nothing, from a hook that can stop the transition', () => {
    const stopping = ['onCreate', 'onBefore', 'onStart', 'onEnter', 'onFinish'];

    const denied = only(stopping, ['to', 'entering']).filter(
      ({ when }) => when !== 'later',
    );

    assert.equal(denied.length, 18);

    for (const { core, runtime } of denied) {
      assert.ok(enteredNothing(core));
      assert.ok(enteredNothing(runtime));
      assert.equal(runtime.ran, 0);
    }
  });

  it("throws core's error", () => {
    for (const { core, runtime } of only(
      ['onCreate', 'onBefore', 'onSuccess'],
      ['to'],
    )) {
      assert.ok(threw(core));
      assert.ok(threw(runtime));
    }
  });

  // Any onError criterion that throws: the transition has already failed.
  it('never runs from onError; core leaves onceSettled pending, and this entry rejects with what failed', () => {
    const failed = only(['onError'], ['to']);
    assert.equal(failed.length, 3);

    for (const { core, runtime } of failed) {
      const [inCore, inRuntime] = [core, runtime].map(({ visits }) =>
        visits.at(-1),
      );

      assert.deepEqual([core.ran, runtime.ran], [0, 0]);
      assert.deepEqual(inCore, {
        settled: 'pending',
        current: 'p.b',
        thrown: '',
        unhandled: ERROR,
      });
      assert.deepEqual(inRuntime, {
        settled: 'broken',
        current: 'p.b',
        thrown: '',
        unhandled: ERROR,
      });
    }
  });
});
