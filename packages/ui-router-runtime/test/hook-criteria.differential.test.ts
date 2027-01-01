import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import '../src/compat.ts';
import { CRITERIA, EVENTS, NAMES, onY } from './hook-criteria-cases.ts';
import type { Case, Outcome, Verdict } from './hook-criteria-cases.ts';

// A hook criterion of any type, against core, which reads one that is no string, function or `true` by its `length`, as a list of globs.

const SCRIPT = fileURLToPath(
  new URL('hook-criteria-cases.ts', import.meta.url),
);

const inChild = (...args: string[]) =>
  new Promise<{ code: unknown; stdout: string; stderr: string }>((resolve) => {
    execFile(
      process.execPath,
      [SCRIPT, ...args],
      {
        env: { ...process.env, NODE_TEST_CONTEXT: undefined },
        maxBuffer: 2 ** 26,
      },
      (error, stdout, stderr) => {
        resolve({ code: error ? error.code : 0, stdout, stderr });
      },
    );
  });

const table = await inChild();

assert.equal(table.code, 0, table.stderr);

// SAFETY: the script prints its cases, whose type it exports.
const cases = JSON.parse(table.stdout) as Case[];

const THROWN = /^Cannot read properties of |is not a function$/;

const verdictOf = ({ ended, ran, next, unhandled }: Outcome): Verdict => {
  if ([ended, ...unhandled].some((message) => THROWN.test(message)))
    return 'throws';

  // One that matches nothing leaves the other hooks running.
  assert.ok(next > 0);

  return ran > 0 ? 'runs' : 'none';
};

describe('differential: a hook criterion of any type', () => {
  it('covers every path and event', () => {
    assert.equal(
      cases.length,
      CRITERIA.length * Object.keys(NAMES).length * EVENTS.length,
    );
  });

  for (const { label } of CRITERIA)
    it(`ends as on core: ${label}`, () => {
      for (const { path, event, verdict, core, runtime } of cases.filter(
        (each) => each.label === label,
      )) {
        assert.equal(verdictOf(core), verdict, `core: ${event} ${path}`);
        assert.deepEqual(runtime, core, `${event} ${path}`);
      }
    });

  it("answers ./compat's is() as on core", async () => {
    const [core, runtime] = await Promise.all([onY('core'), onY('runtime')]);

    for (const { label, of } of CRITERIA)
      for (const path of ['to', 'from'] as const) {
        const [expected, actual] = [core, runtime].map((router) => {
          const transition = router.globals.successfulTransitions.peekTail()!;

          try {
            return transition.is({ [path]: of('y') });
          } catch (error) {
            return String(error);
          }
        });

        assert.deepEqual(actual, expected, `${label}, ${path}`);
      }
  });
});

// Without a listener, Node ends the process on an unhandled rejection.
describe('the process, after a hook with a criterion of another type', () => {
  const CODES = { '0': 0, '{}': 0, 'a Set': 0, 'an array-like': 0, null: 1 };

  const runs = ['onSuccess', 'onError'].flatMap((event) =>
    Object.entries(CODES).flatMap(([label, code]) =>
      (['core', 'runtime'] as const).map((name) => ({
        title: `${code ? 'exits' : 'goes on'}, on ${name}: ${event}, ${label}`,
        args: [name, event, label],
        code,
      })),
    ),
  );

  describe('', { concurrency: 4 }, () => {
    for (const { title, args, code } of runs)
      it(title, async () => {
        const result = await inChild(...args);

        assert.equal(result.code, code, result.stderr);
        assert.equal(result.stdout, code ? '' : 'done');
      });
  });
});
