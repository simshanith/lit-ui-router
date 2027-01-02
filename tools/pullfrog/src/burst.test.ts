// Replays the 25 review requests of 2 January 2027 through the gate and the drain. The
// request times and agent job durations are real; the delays in between are typical ones.
import assert from 'node:assert/strict';
import { it } from 'node:test';

import {
  MAX_IN_FLIGHT,
  MAX_PER_HOUR,
  mayRun,
  planDrain,
  roomAt,
  type PullfrogRun,
} from './backoff.ts';

const SECOND = 1000;

const HOUR = 3600 * SECOND;

const START = Date.parse('2027-01-02T05:30:00Z');

/** Each request: seconds after 05:30 UTC, and how many seconds its review took. */
const REQUESTS: readonly (readonly [at: number, took: number])[] = [
  [25, 191],
  [92, 116],
  [144, 599],
  [336, 293],
  [429, 469],
  [582, 186],
  [694, 714],
  [752, 430],
  [899, 167],
  [1028, 431],
  [1037, 392],
  [1038, 397],
  [1104, 234],
  [1340, 118],
  [1341, 150],
  [1342, 247],
  [1343, 134],
  [1345, 168],
  [1345, 294],
  [1347, 335],
  [1348, 277],
  [1350, 386],
  [1351, 195],
  [1473, 202],
  [1474, 280],
];

/** From a run's start to its gate's verdict. */
const GATE_MS = 30 * SECOND;

/** From a gate's verdict to its agent job. */
const AGENT_MS = 5 * SECOND;

/** From a run's end to the drain it triggers. */
const DRAIN_MS = 40 * SECOND;

type Live = { -readonly [K in keyof PullfrogRun]: PullfrogRun[K] };

const replay = () => {
  const events: { at: number; act: (now: number) => void }[] = [];
  const runs: Live[] = [];
  const peak = { inFlight: 0, perHour: 0 };
  let deferrals = 0;
  let lastEnd = 0;

  const schedule = (at: number, act: (now: number) => void): void => {
    events.push({ at, act });
  };

  const drain = (now: number): void => {
    for (const { id } of planDrain(runs, now).rerun) {
      const run = runs[id];
      run.attempt += 1;
      start(run, now);
    }
  };

  const end = (run: Live, outcome: 'served' | 'deferred', now: number) => {
    run.claim = 'none';
    run.state = outcome === 'served' ? 'done' : 'failed';

    run.attempts = [
      ...run.attempts,
      { startedAt: run.startedAt, endedAt: now, outcome },
    ];

    schedule(now + DRAIN_MS, drain);
  };

  const gate = (run: Live, now: number): void => {
    const verdict = mayRun({ kind: 'clear' }, roomAt(runs, now, run.id), now);

    if (verdict.kind !== 'run') {
      deferrals += 1;
      end(run, 'deferred', now);

      return;
    }

    run.claim = 'admitted';

    schedule(now + AGENT_MS, (startedAt) => {
      run.agentStarts = [...run.agentStarts, startedAt];
      const starts = runs.flatMap(({ agentStarts }) => agentStarts);
      const recent = starts.filter((time) => time > startedAt - HOUR);
      peak.perHour = Math.max(peak.perHour, recent.length);

      schedule(startedAt + REQUESTS[run.id][1] * SECOND, (endedAt) => {
        lastEnd = endedAt;
        end(run, 'served', endedAt);
      });
    });

    const admitted = runs.filter(({ claim }) => claim === 'admitted');
    peak.inFlight = Math.max(peak.inFlight, admitted.length);
  };

  const start = (run: Live, now: number): void => {
    run.state = 'in-flight';
    run.claim = 'undecided';
    run.startedAt = now;
    schedule(now + GATE_MS, (decidedAt) => {
      gate(run, decidedAt);
    });
  };

  for (const [id, [at]] of REQUESTS.entries())
    schedule(START + at * SECOND, (now) => {
      const run: Live = {
        id,
        title: `Review #${id}`,
        createdAt: now,
        startedAt: now,
        attempt: 1,
        state: 'in-flight',
        claim: 'undecided',
        agentStarts: [],
        attempts: [],
      };

      runs.push(run);
      start(run, now);
    });

  // The half-hourly schedule, at :07 and :37
  for (let at = START + 7 * 60 * SECOND; at < START + 12 * HOUR; at += HOUR / 2)
    schedule(at, drain);

  for (;;) {
    events.sort((a, b) => a.at - b.at);
    const next = events.shift();

    if (next === undefined) break;

    next.act(next.at);
  }

  return { runs, peak, deferrals, lastEnd };
};

it('serves every request of the 2 January burst within the cap', (t) => {
  const { runs, peak, deferrals, lastEnd } = replay();

  t.diagnostic(
    `${deferrals} deferrals of ${runs.filter(({ attempt }) => attempt > 1).length} runs, ${peak.inFlight} at once, ${peak.perHour} in an hour, done ${new Date(lastEnd).toISOString()}`,
  );

  assert.equal(runs.length, 25);
  assert.ok(runs.every(({ state }) => state === 'done'));
  assert.equal(peak.inFlight, MAX_IN_FLIGHT);
  // The whole burst fits in the hour
  assert.ok(REQUESTS.length <= MAX_PER_HOUR);
  assert.equal(peak.perHour, REQUESTS.length);
  // Deferring and rerunning again and again would spend a run's attempts
  assert.ok(runs.every(({ attempt }) => attempt <= 2));
});
