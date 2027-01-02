// The back-off and the cap: pure, from recent runs and a clock. Nothing is stored;
// every caller derives the same state from the same runs.

const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

const DAY = 24 * HOUR;

/**
 * When the free-model limit is assumed to reset, as an offset into the UTC day.
 * OpenCode's published limiter counts requests per UTC date; the 20 December
 * outage ran from 03:38 to past 22:16 UTC, which rules out a 05:00 reset.
 */
export const RESET_UTC_MS = 0;

/** The wait after a first refusal; a rerun this much later has passed before. */
export const BASE_DELAY_MS = 10 * MINUTE;

/** Each further refusal multiplies the wait by this. */
export const DELAY_FACTOR = 2;

/** The longest wait, so a limit that clears early is noticed within hours. */
export const MAX_DELAY_MS = 4 * HOUR;

/** A run older than this is given up: a day to reach the reset, the rest to drain the queue. */
export const QUEUE_MS = 30 * HOUR;

/** Attempts per run; a lone run probing a whole day at the delays above uses fewer. */
export const MAX_ATTEMPTS = 12;

/**
 * Reviews at once. Six and seven were served together on 2 January and 16 December;
 * with 12 in flight on 2 January one was refused.
 */
export const MAX_IN_FLIGHT = 5;

/** Reviews started in any hour: as many as in the busiest hour of 16 December, which had no refusal. */
export const MAX_PER_HOUR = 15;

/** Reruns one drain starts once the back-off is clear; during one it sends a single probe. */
export const MAX_RERUNS_PER_DRAIN = 3;

/** How far back runs are read: a run's last rerun plus the day its refusal counts for, rounded up. */
export const LOOKBACK_MS = QUEUE_MS + 2 * DAY;

/**
 * How one attempt ended: the model served it, the model refused it, the gate
 * deferred it before it reached the model, or it says nothing about the limit.
 */
export type Outcome = 'served' | 'refused' | 'deferred' | 'other';

/** One finished attempt of a run; times are epoch milliseconds. */
export type Attempt = {
  readonly startedAt: number;
  readonly endedAt: number;
  readonly outcome: Outcome;
};

/** One Pullfrog run with the attempts that have finished, oldest first. */
export type PullfrogRun = {
  readonly id: number;
  readonly title: string;
  readonly createdAt: number;
  /** The latest attempt's number, finished or not. */
  readonly attempt: number;
  readonly state: 'in-flight' | 'failed' | 'done';
  /** When the latest attempt started, finished or not. */
  readonly startedAt: number;
  /**
   * The latest attempt's claim on the model: its gate has yet to decide, its gate let
   * it through and its agent job has not ended, or none.
   */
  readonly claim: 'undecided' | 'admitted' | 'none';
  /** When each agent job started, over every attempt; a deferred attempt has none. */
  readonly agentStarts: readonly number[];
  readonly attempts: readonly Attempt[];
};

/** Whether the model may be called: freely, or not before `until`. */
export type Backoff =
  | { readonly kind: 'clear' }
  | {
      readonly kind: 'backoff';
      readonly refusals: number;
      readonly until: number;
    };

/** What the cap counts, and how many more reviews may start. */
export type Room = {
  readonly inFlight: number;
  readonly lastHour: number;
  readonly free: number;
};

/** What happens to one waiting run. */
export type Verdict =
  | { readonly kind: 'run' }
  | { readonly kind: 'wait'; readonly until: number }
  | { readonly kind: 'full' }
  | { readonly kind: 'give-up'; readonly reason: 'age' | 'attempts' };

/** The latest reset at or before `now`. */
export const lastReset = (now: number): number =>
  Math.floor((now - RESET_UTC_MS) / DAY) * DAY + RESET_UTC_MS;

/** From when a served run still matters: it can clear a refusal since the reset, or count in the hour. */
export const servedCountsSince = (now: number): number =>
  Math.min(lastReset(now), now - HOUR);

/** The wait after `refusals` refusals in a row. */
export const delayAfter = (refusals: number): number =>
  Math.min(BASE_DELAY_MS * DELAY_FACTOR ** (refusals - 1), MAX_DELAY_MS);

/** The start of the last attempt the model served; 0 without one. */
export const lastServedStart = (runs: readonly PullfrogRun[]): number =>
  Math.max(
    0,
    ...runs
      .flatMap((run) => run.attempts)
      .flatMap(({ outcome, startedAt }) =>
        outcome === 'served' ? [startedAt] : [],
      ),
  );

/**
 * The back-off in force. A reset clears it, and so does a served attempt that
 * started after the refusal; one already in flight says nothing about it. Refusals
 * of attempts that were in flight together count once: only an attempt started
 * after the last counted refusal had a chance to know better.
 */
export const backoffAt = (
  runs: readonly PullfrogRun[],
  now: number,
): Backoff => {
  const reset = lastReset(now);
  const served = lastServedStart(runs);

  const refused = runs
    .flatMap((run) => run.attempts)
    .filter(
      ({ outcome, endedAt }) =>
        outcome === 'refused' && endedAt >= reset && endedAt >= served,
    )
    .toSorted((a, b) => a.endedAt - b.endedAt);

  const last = refused.at(-1);

  if (last === undefined) return { kind: 'clear' };

  let refusals = 0;
  let countedAt = -Infinity;

  for (const { startedAt, endedAt } of refused) {
    if (startedAt < countedAt) continue;

    refusals += 1;
    countedAt = endedAt;
  }

  return {
    kind: 'backoff',
    refusals,
    until: Math.min(last.endedAt + delayAfter(refusals), reset + DAY),
  };
};

const startedBefore = (a: PullfrogRun, b: PullfrogRun): boolean =>
  a.startedAt < b.startedAt || (a.startedAt === b.startedAt && a.id < b.id);

/**
 * The room under the cap, as the run `selfId` sees it from its own gate, or as a drain
 * does without one. Gates that decide together rank themselves by start: each counts
 * the undecided runs ahead of it, so a burst can't see itself as free room.
 */
export const roomAt = (
  runs: readonly PullfrogRun[],
  now: number,
  selfId?: number,
): Room => {
  const self = runs.find(({ id }) => id === selfId);

  const claims = runs.filter((run) => {
    if (run.id === selfId || run.claim === 'none') return false;

    return (
      run.claim === 'admitted' || self === undefined || startedBefore(run, self)
    );
  });

  // A claim whose agent job has not started yet will use the hour too
  const pending = claims.filter(
    (run) => !run.agentStarts.some((start) => start >= run.startedAt),
  );

  const started = runs
    .flatMap((run) => run.agentStarts)
    .filter((start) => start > now - HOUR);

  const inFlight = claims.length;
  const lastHour = started.length + pending.length;

  return {
    inFlight,
    lastHour,
    free: Math.max(
      0,
      Math.min(MAX_IN_FLIGHT - inFlight, MAX_PER_HOUR - lastHour),
    ),
  };
};

/**
 * Whether a run may call the model now, and if not, when. Once the delay is over
 * every new run with room may, until one is refused; only reruns are held to a single probe.
 */
export const mayRun = (
  backoff: Backoff,
  room: Room,
  now: number,
): Exclude<Verdict, { kind: 'give-up' }> => {
  if (backoff.kind === 'backoff' && now < backoff.until)
    return { kind: 'wait', until: backoff.until };

  return room.free > 0 ? { kind: 'run' } : { kind: 'full' };
};

/** Whether a failed run's latest attempt ended refused or deferred: the queue. */
export const isWaiting = (run: PullfrogRun): boolean => {
  if (run.state !== 'failed') return false;

  const latest = run.attempts.at(-1)?.outcome;

  return latest === 'refused' || latest === 'deferred';
};

/** What happens to a waiting run. */
export const verdictFor = (
  run: PullfrogRun,
  backoff: Backoff,
  room: Room,
  now: number,
): Verdict => {
  if (now - run.createdAt > QUEUE_MS) return { kind: 'give-up', reason: 'age' };

  if (run.attempt >= MAX_ATTEMPTS)
    return { kind: 'give-up', reason: 'attempts' };

  return mayRun(backoff, room, now);
};

/** One drain: the state it read, every waiting run's verdict, and the runs to rerun. */
export type DrainPlan = {
  readonly backoff: Backoff;
  readonly room: Room;
  readonly waiting: readonly {
    readonly run: PullfrogRun;
    readonly verdict: Verdict;
  }[];
  readonly rerun: readonly PullfrogRun[];
};

/** How many reruns to start: one probe during a back-off, and none beside a run in flight. */
const rerunLimit = (backoff: Backoff, runs: readonly PullfrogRun[]): number => {
  if (backoff.kind === 'clear') return MAX_RERUNS_PER_DRAIN;

  return runs.some((run) => run.state === 'in-flight') ? 0 : 1;
};

/**
 * Plans a drain. The oldest runs go first; during a back-off the ones with the fewest
 * attempts do, so probes don't spend one run's.
 */
export const planDrain = (
  runs: readonly PullfrogRun[],
  now: number,
): DrainPlan => {
  const backoff = backoffAt(runs, now);
  const room = roomAt(runs, now);

  const waiting = runs
    .filter(isWaiting)
    .toSorted(
      (a, b) =>
        (backoff.kind === 'clear' ? 0 : a.attempt - b.attempt) || a.id - b.id,
    )
    .map((run) => ({ run, verdict: verdictFor(run, backoff, room, now) }));

  return {
    backoff,
    room,
    waiting,
    rerun: waiting
      .filter(({ verdict }) => verdict.kind === 'run')
      .slice(0, Math.min(rerunLimit(backoff, runs), room.free))
      .map(({ run }) => run),
  };
};
