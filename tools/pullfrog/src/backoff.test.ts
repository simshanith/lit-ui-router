import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  backoffAt,
  BASE_DELAY_MS,
  delayAfter,
  lastReset,
  MAX_ATTEMPTS,
  MAX_DELAY_MS,
  MAX_IN_FLIGHT,
  MAX_PER_HOUR,
  MAX_RERUNS_PER_DRAIN,
  mayRun,
  planDrain,
  QUEUE_MS,
  roomAt,
  verdictFor,
  type Outcome,
  type PullfrogRun,
  type Room,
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
  startedAt: attempts.at(-1)?.[0] ?? at('00:00:00'),
  claim: 'none',
  agentStarts: attempts.flatMap(([startedAt, outcome]) =>
    outcome === 'deferred' ? [] : [startedAt],
  ),
  attempts: attempts.map(([startedAt, outcome]) => ({
    startedAt,
    endedAt: startedAt + MINUTE,
    outcome,
  })),
  ...overrides,
});

const EMPTY: Room = { inFlight: 0, lastHour: 0, free: MAX_IN_FLIGHT };

/** A run requested at `startedAt` whose gate let it through or has yet to decide. */
const claiming = (
  startedAt: number,
  claim: 'undecided' | 'admitted',
  overrides: Partial<PullfrogRun> = {},
): PullfrogRun =>
  run([], {
    attempt: 1,
    state: 'in-flight',
    createdAt: startedAt,
    startedAt,
    claim,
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
    assert.deepEqual(mayRun(backoff, EMPTY, at('05:00:00')), { kind: 'run' });
    assert.deepEqual(backoffAt([], at('05:00:00')), { kind: 'clear' });
  });

  it('waits the base delay after a first refusal, then lets a run through', () => {
    const backoff = backoffAt(
      [run([[at('03:37:00'), 'refused']])],
      at('03:39:00'),
    );

    const until = at('03:48:00');

    assert.deepEqual(backoff, { kind: 'backoff', refusals: 1, until });
    assert.deepEqual(mayRun(backoff, EMPTY, until - 1), {
      kind: 'wait',
      until,
    });
    assert.deepEqual(mayRun(backoff, EMPTY, until), { kind: 'run' });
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

describe('the cap', () => {
  const now = at('12:00:00');

  it('is pinned to the measured numbers', () => {
    assert.equal(MAX_IN_FLIGHT, 5);
    assert.equal(MAX_PER_HOUR, 30);
    assert.equal(MAX_RERUNS_PER_DRAIN, 3);
  });

  it('lets a burst of gates deciding together fill it once, in start order', () => {
    // The 12 requests of 2 January came within seconds and their gates overlapped
    const burst = Array.from({ length: 12 }, (_, i) =>
      claiming(now + Math.floor(i / 2) * 1000, 'undecided'),
    );

    const verdicts = burst.map(
      ({ id }) =>
        mayRun({ kind: 'clear' }, roomAt(burst, now, id), now + MINUTE).kind,
    );

    assert.deepEqual(verdicts, [
      ...Array.from({ length: MAX_IN_FLIGHT }, () => 'run'),
      ...Array.from({ length: 12 - MAX_IN_FLIGHT }, () => 'full'),
    ]);
  });

  it('lets one run more through for each gate that read the list too early to see another', () => {
    const before = Array.from({ length: MAX_IN_FLIGHT - 1 }, () =>
      claiming(now - MINUTE, 'admitted'),
    );

    const racing = [claiming(now, 'undecided'), claiming(now, 'undecided')];

    const admitted = racing.filter(
      (self) => roomAt([...before, self], now, self.id).free > 0,
    );

    assert.equal(before.length + admitted.length, MAX_IN_FLIGHT + 1);
  });

  it('counts a younger run already let through, and not one still deciding', () => {
    const self = claiming(now - MINUTE, 'undecided');
    const others = [claiming(now, 'undecided'), claiming(now, 'admitted')];

    assert.equal(roomAt([self, ...others], now, self.id).inFlight, 1);
  });

  it('counts everything in flight without a run of its own, as in a drain', () => {
    const runs = [claiming(now, 'undecided'), claiming(now, 'admitted')];

    assert.equal(roomAt(runs, now).inFlight, 2);
    // A run GitHub does not list yet takes itself for the newest
    assert.equal(roomAt(runs, now, -1).inFlight, 2);
  });

  it('leaves the run itself out, and counts what its earlier attempts started', () => {
    const self = claiming(now, 'undecided', {
      attempt: 3,
      agentStarts: [now - 30 * MINUTE],
    });

    assert.deepEqual(roomAt([self], now, self.id), {
      inFlight: 0,
      lastHour: 1,
      free: MAX_IN_FLIGHT,
    });
  });

  it('counts an agent job once, whether it has started or is about to', () => {
    const runs = [
      claiming(now - MINUTE, 'admitted'),
      claiming(now - MINUTE, 'admitted', { agentStarts: [now] }),
      claiming(now - MINUTE, 'admitted', {
        attempt: 2,
        agentStarts: [now - 20 * MINUTE],
      }),
    ];

    // The third run's first attempt and its rerun are two starts
    assert.deepEqual(roomAt(runs, now), {
      inFlight: 3,
      lastHour: 4,
      free: MAX_IN_FLIGHT - 3,
    });
  });

  it('spends the hour on agent jobs only, until they are an hour old', () => {
    const hourOld = now - HOUR;

    const runs = [
      ...Array.from({ length: MAX_PER_HOUR - 1 }, () =>
        run([[hourOld + 1, 'served']]),
      ),
      run([[hourOld, 'served']]),
      ...Array.from({ length: 20 }, () => run([[now - MINUTE, 'deferred']])),
    ];

    assert.deepEqual(roomAt(runs, now), {
      inFlight: 0,
      lastHour: MAX_PER_HOUR - 1,
      free: 1,
    });

    runs.push(run([[now - MINUTE, 'served']]));

    const room = roomAt(runs, now);

    assert.equal(room.free, 0);
    assert.deepEqual(mayRun({ kind: 'clear' }, room, now), { kind: 'full' });
    assert.equal(roomAt(runs, now + 1).free, MAX_IN_FLIGHT);
  });

  it('gives a back-off the last word on when to run', () => {
    const until = now + MINUTE;
    const backoff = { kind: 'backoff', refusals: 1, until } as const;
    const full = { ...EMPTY, free: 0 };

    assert.deepEqual(mayRun(backoff, full, now), { kind: 'wait', until });
    assert.deepEqual(mayRun(backoff, full, until), { kind: 'full' });
  });
});

describe('verdictFor', () => {
  const clear = { kind: 'clear' } as const;
  const waiting = run([[at('03:37:00'), 'refused']]);

  it('gives up by age, past the limit and not at it', () => {
    const limit = waiting.createdAt + QUEUE_MS;

    assert.deepEqual(verdictFor(waiting, clear, EMPTY, limit), { kind: 'run' });
    assert.deepEqual(verdictFor(waiting, clear, EMPTY, limit + 1), {
      kind: 'give-up',
      reason: 'age',
    });
  });

  it('gives up once the attempts are spent', () => {
    const spent = { ...waiting, attempt: MAX_ATTEMPTS };

    assert.deepEqual(verdictFor(spent, clear, EMPTY, at('04:00:00')), {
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

  it('reruns the oldest deferred run first, however often it was tried', () => {
    const old = run([
      [at('03:00:00'), 'deferred'],
      [at('03:30:00'), 'deferred'],
    ]);

    const young = run([[at('03:10:00'), 'deferred']]);
    const plan = planDrain([young, old], at('04:30:00'));

    assert.deepEqual(ids(plan.rerun), [old.id, young.id]);
  });

  it('reruns no more than there is room for', () => {
    const waiting = [1, 2, 3].map((hour) =>
      run([[at('00:00:00') + hour * HOUR, 'deferred']]),
    );

    const busy = (count: number): PullfrogRun[] =>
      Array.from({ length: count }, () => claiming(at('04:29:00'), 'admitted'));

    const plan = (count: number) =>
      planDrain([...waiting, ...busy(count)], at('04:30:00'));

    assert.deepEqual(ids(plan(0).rerun), ids(waiting));

    assert.deepEqual(
      ids(plan(MAX_IN_FLIGHT - 1).rerun),
      ids(waiting).slice(0, 1),
    );

    const full = plan(MAX_IN_FLIGHT);

    assert.deepEqual(full.rerun, []);
    assert.deepEqual(
      full.waiting.map(({ verdict }) => verdict.kind),
      ['full', 'full', 'full'],
    );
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
