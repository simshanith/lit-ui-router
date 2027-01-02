// The back-off decision: pure, from recent runs and a clock. Nothing is stored;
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

/** What happens to one waiting run. */
export type Verdict =
  | { readonly kind: 'run' }
  | { readonly kind: 'wait'; readonly until: number }
  | { readonly kind: 'give-up'; readonly reason: 'age' | 'attempts' };

/** The latest reset at or before `now`. */
export const lastReset = (now: number): number =>
  Math.floor((now - RESET_UTC_MS) / DAY) * DAY + RESET_UTC_MS;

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

/**
 * Whether a run may call the model now, and if not, when. Once the delay is over
 * every new run may, until one is refused; only reruns are held to a single probe.
 */
export const mayRun = (
  backoff: Backoff,
  now: number,
): Exclude<Verdict, { kind: 'give-up' }> =>
  backoff.kind === 'backoff' && now < backoff.until
    ? { kind: 'wait', until: backoff.until }
    : { kind: 'run' };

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
  now: number,
): Verdict => {
  if (now - run.createdAt > QUEUE_MS) return { kind: 'give-up', reason: 'age' };

  if (run.attempt >= MAX_ATTEMPTS)
    return { kind: 'give-up', reason: 'attempts' };

  return mayRun(backoff, now);
};

/** One drain: the state it read, every waiting run's verdict, and the runs to rerun. */
export type DrainPlan = {
  readonly backoff: Backoff;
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

/** Plans a drain; runs with the fewest attempts go first, so probes don't spend one run's. */
export const planDrain = (
  runs: readonly PullfrogRun[],
  now: number,
): DrainPlan => {
  const backoff = backoffAt(runs, now);

  const waiting = runs
    .filter(isWaiting)
    .toSorted((a, b) => a.attempt - b.attempt || a.id - b.id)
    .map((run) => ({ run, verdict: verdictFor(run, backoff, now) }));

  return {
    backoff,
    waiting,
    rerun: waiting
      .filter(({ verdict }) => verdict.kind === 'run')
      .slice(0, rerunLimit(backoff, runs))
      .map(({ run }) => run),
  };
};
