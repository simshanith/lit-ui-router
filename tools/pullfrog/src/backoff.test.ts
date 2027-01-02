import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  backoffAt,
  BASE_DELAY_MS,
  delayAfter,
  lastReset,
  MAX_ATTEMPTS,
  MAX_DELAY_MS,
  MAX_RERUNS_PER_DRAIN,
  mayRun,
  planDrain,
  QUEUE_MS,
  verdictFor,
  type Outcome,
  type PullfrogRun,
} from './backoff.ts';

const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

const at = (time: string): number => Date.parse(`2026-12-20T${time}Z`);

const NEXT_RESET = at('00:00:00') + 24 * HOUR;

let nextId = 1;

/** A run of one-minute attempts, each `[start, outcome]`. */
const run = (
  attempts: readonly (readonly [start: number, outcome: Outcome])[],
  overrides: Partial<PullfrogRun> = {},
): PullfrogRun => ({
  id: nextId++,
  title: 'Review #1',
  createdAt: attempts[0]?.[0] ?? at('00:00:00'),
  attempt: attempts.length,
  state: 'failed',
  attempts: attempts.map(([startedAt, outcome]) => ({
    startedAt,
    endedAt: startedAt + MINUTE,
    outcome,
  })),
  ...overrides,
});

describe('lastReset', () => {
  it('is the current day start, and now itself exactly at the reset', () => {
    assert.equal(lastReset(at('03:38:00')), at('00:00:00'));
    assert.equal(lastReset(at('00:00:00')), at('00:00:00'));
    assert.equal(lastReset(at('00:00:00') - 1), at('00:00:00') - 24 * HOUR);
  });
});

describe('delayAfter', () => {
  it('grows from the base to the cap', () => {
    const minutes = [1, 2, 3, 4, 5, 6, 7].map((n) => delayAfter(n) / MINUTE);

    assert.deepEqual(minutes, [10, 20, 40, 80, 160, 240, 240]);
    assert.equal(delayAfter(1), BASE_DELAY_MS);
    assert.equal(delayAfter(500), MAX_DELAY_MS);
  });
});

describe('backoffAt', () => {
  it('runs without a refusal, however many runs came before', () => {
    const served = Array.from({ length: 200 }, (_, i) =>
      run([[at('00:00:00') + i * MINUTE, 'served']]),
    );

    const backoff = backoffAt(served, at('05:00:00'));

    assert.deepEqual(backoff, { kind: 'clear' });
    assert.deepEqual(mayRun(backoff, at('05:00:00')), { kind: 'run' });
    assert.deepEqual(backoffAt([], at('05:00:00')), { kind: 'clear' });
  });

  it('waits the base delay after a first refusal, then lets a run through', () => {
    const backoff = backoffAt(
      [run([[at('03:37:00'), 'refused']])],
      at('03:39:00'),
    );

    const until = at('03:48:00');

    assert.deepEqual(backoff, { kind: 'backoff', refusals: 1, until });
    assert.deepEqual(mayRun(backoff, until - 1), { kind: 'wait', until });
    assert.deepEqual(mayRun(backoff, until), { kind: 'run' });
  });

  it('doubles the delay with each refusal, across runs and attempts', () => {
    const runs = [
      run([
        [at('03:37:00'), 'refused'],
        [at('03:50:00'), 'refused'],
      ]),
      run([[at('04:20:00'), 'refused']]),
    ];

    assert.deepEqual(backoffAt(runs, at('04:22:00')), {
      kind: 'backoff',
      refusals: 3,
      until: at('05:01:00'),
    });
  });

  it('counts refusals of runs in flight together once', () => {
    const runs = [0, 10, 20, 30].map((seconds) =>
      run([[at('03:37:00') + seconds * 1000, 'refused']]),
    );

    assert.deepEqual(backoffAt(runs, at('03:40:00')), {
      kind: 'backoff',
      refusals: 1,
      until: at('03:48:30'),
    });
  });

  it('never waits past the next reset', () => {
    const backoff = backoffAt(
      [run([[at('23:55:00'), 'refused']])],
      at('23:57:00'),
    );

    assert.deepEqual(backoff, {
      kind: 'backoff',
      refusals: 1,
      until: NEXT_RESET,
    });
  });

  it('clears exactly at the reset, not a millisecond before', () => {
    const runs = [run([[at('23:55:00'), 'refused']])];

    assert.equal(backoffAt(runs, NEXT_RESET - 1).kind, 'backoff');
    assert.deepEqual(backoffAt(runs, NEXT_RESET), { kind: 'clear' });
  });

  it('counts a refusal that ends at the reset against the new day', () => {
    const runs = [run([[NEXT_RESET - MINUTE, 'refused']])];

    assert.deepEqual(backoffAt(runs, NEXT_RESET), {
      kind: 'backoff',
      refusals: 1,
      until: NEXT_RESET + BASE_DELAY_MS,
    });
  });

  it('clears on a run served after the refusals, and starts over after it', () => {
    const before = [
      run([[at('03:37:00'), 'refused']]),
      run([[at('03:50:00'), 'refused']]),
      run([[at('04:15:00'), 'served']]),
    ];

    assert.deepEqual(backoffAt(before, at('04:17:00')), { kind: 'clear' });

    const after = [...before, run([[at('05:00:00'), 'refused']])];
    const backoff = backoffAt(after, at('05:02:00'));

    assert.equal(backoff.kind === 'backoff' && backoff.refusals, 1);
  });

  it('stays engaged when a run that started before the refusal is served after it', () => {
    // 2 January 2027: the agent jobs of the run served last and of the refused run
    const jan = (time: string): number => Date.parse(`2027-01-02T${time}Z`);

    const servedRun = run([], {
      attempts: [
        {
          startedAt: jan('05:57:46'),
          endedAt: jan('06:00:00'),
          outcome: 'served',
        },
      ],
    });

    const refusedRun = run([], {
      attempts: [
        {
          startedAt: jan('05:58:32'),
          endedAt: jan('05:59:37'),
          outcome: 'refused',
        },
      ],
    });

    const backoff = backoffAt([servedRun, refusedRun], jan('06:00:01'));

    assert.deepEqual(backoff, {
      kind: 'backoff',
      refusals: 1,
      until: jan('06:09:37'),
    });

    const later = run([[jan('06:09:37'), 'served']]);

    assert.deepEqual(
      backoffAt([servedRun, refusedRun, later], jan('06:11:00')),
      { kind: 'clear' },
    );
  });

  it('keeps only the refusals that came after the served run started', () => {
    const runs = [
      run([[at('03:37:00'), 'refused']]),
      run([[at('03:50:00'), 'served']]),
      run([[at('03:50:30'), 'refused']]),
    ];

    assert.deepEqual(backoffAt(runs, at('03:52:00')), {
      kind: 'backoff',
      refusals: 1,
      until: at('04:01:30'),
    });
  });

  it('ignores runs that failed for another reason or were deferred', () => {
    const runs = [
      run([[at('03:37:00'), 'other']]),
      run([[at('03:50:00'), 'deferred']]),
    ];

    assert.deepEqual(backoffAt(runs, at('03:52:00')), { kind: 'clear' });
  });
});

describe('verdictFor', () => {
  const clear = { kind: 'clear' } as const;
  const waiting = run([[at('03:37:00'), 'refused']]);

  it('gives up by age, past the limit and not at it', () => {
    const limit = waiting.createdAt + QUEUE_MS;

    assert.deepEqual(verdictFor(waiting, clear, limit), { kind: 'run' });
    assert.deepEqual(verdictFor(waiting, clear, limit + 1), {
      kind: 'give-up',
      reason: 'age',
    });
  });

  it('gives up once the attempts are spent', () => {
    const spent = { ...waiting, attempt: MAX_ATTEMPTS };

    assert.deepEqual(verdictFor(spent, clear, at('04:00:00')), {
      kind: 'give-up',
      reason: 'attempts',
    });
  });

  it('leaves a lone run attempts for the reset after refusals all day', () => {
    const attempts: [number, Outcome][] = [[at('00:01:00'), 'refused']];

    for (;;) {
      const now = attempts.at(-1)![0] + MINUTE;
      const backoff = backoffAt([run(attempts)], now);
      assert.equal(backoff.kind, 'backoff');
      const until = backoff.kind === 'backoff' ? backoff.until : now;

      if (until === NEXT_RESET) break;

      attempts.push([until, 'refused']);
    }

    assert.ok(attempts.length < MAX_ATTEMPTS, `${attempts.length} attempts`);
  });
});

describe('planDrain', () => {
  const ids = (runs: readonly PullfrogRun[]): number[] => runs.map((r) => r.id);

  it('reruns nothing while the delay runs', () => {
    const plan = planDrain(
      [run([[at('03:37:00'), 'refused']])],
      at('03:40:00'),
    );

    assert.equal(plan.waiting[0]?.verdict.kind, 'wait');
    assert.deepEqual(plan.rerun, []);
  });

  it('sends one probe when due, the run with the fewest attempts first', () => {
    const tried = run([
      [at('03:37:00'), 'refused'],
      [at('03:50:00'), 'refused'],
    ]);

    const deferred = run([[at('04:00:00'), 'deferred']]);
    const plan = planDrain([tried, deferred], at('04:30:00'));

    assert.deepEqual(ids(plan.rerun), [deferred.id]);
  });

  it('sends no probe beside a run in flight', () => {
    const runs = [
      run([[at('03:37:00'), 'refused']]),
      run([], { attempt: 1, state: 'in-flight' }),
    ];

    assert.deepEqual(planDrain(runs, at('04:30:00')).rerun, []);
  });

  it('drains the queue in batches once the reset clears it', () => {
    const runs = [1, 2, 3, 4, 5].map((hour) =>
      run([[at('12:00:00') + hour * HOUR, 'deferred']]),
    );

    runs.push(run([[at('11:00:00'), 'refused']]));
    const plan = planDrain(runs, NEXT_RESET);

    assert.equal(plan.waiting.length, 6);
    assert.deepEqual(ids(plan.rerun), ids(runs).slice(0, MAX_RERUNS_PER_DRAIN));
  });

  it('leaves out runs that were served, failed otherwise, or rerun already', () => {
    const runs = [
      run([[at('03:00:00'), 'served']]),
      run([[at('03:10:00'), 'other']]),
      run([[at('03:20:00'), 'deferred']], { attempt: 2, state: 'in-flight' }),
      // Attempt 2 was cancelled before a job said anything
      run([[at('03:30:00'), 'deferred']], { attempt: 2, state: 'done' }),
    ];

    assert.deepEqual(planDrain(runs, at('05:00:00')).waiting, []);
  });
});
