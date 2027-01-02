import type { Tx } from '../fold.ts';
import type { CurrentEvent, RouterEvent, Session } from '../schema.ts';

// The router's shape, which a replay shows from its first frame; `current` follows the playhead instead.
const STRUCTURE: ReadonlySet<string> = new Set(['config', 'states', 'views']);

/** The stretch of the event clock a replay covers: its first recorded event to its last. */
export interface ReplaySpan {
  start: number;
  end: number;
}

export const replaySpan = (session: Session): ReplaySpan => {
  const times = session.events
    .filter((event) => !STRUCTURE.has(event.type) && event.type !== 'current')
    .map((event) => event.t);

  const start = times.length ? Math.min(...times) : session.t;

  return { start, end: times.length ? Math.max(...times) : start };
};

// Where the router stood at `at`: the last transition to succeed by then, else where the first one left from, else the export's.
const currentAt = (
  events: readonly RouterEvent[],
  at: number,
  snapshot: CurrentEvent,
  happened: (event: RouterEvent) => boolean,
): CurrentEvent => {
  const succeeded = new Set(
    events.flatMap((event) =>
      event.type === 'result' && event.outcome === 'success' && happened(event)
        ? [event.id]
        : [],
    ),
  );

  const transitions = events.flatMap((event) =>
    event.type === 'transition' ? [event] : [],
  );

  const last = transitions.findLast((tx) => succeeded.has(tx.id));
  const first = transitions[0];

  if (!first) return snapshot;

  return last
    ? { ...snapshot, t: at, name: last.to, params: last.toParams }
    : { ...snapshot, t: at, name: first.from, params: first.fromParams };
};

/**
 * The session as it stood at `at` on its event clock: what had happened by then, with spans cut where they had got to.
 * With `last`, a `seq`, what had happened is every event up to it, and the router's shape is the one it had then.
 */
export const sessionAt = (
  session: Session,
  at: number,
  last?: number,
): Session => {
  const happened = (event: RouterEvent) =>
    last === undefined ? event.t <= at : event.seq <= last;

  // The first snapshot of a type stands in before any was taken.
  const shown = (event: RouterEvent) =>
    last === undefined ||
    happened(event) ||
    session.events.find(({ type }) => type === event.type) === event;

  const events = session.events.flatMap((event): RouterEvent[] => {
    if (event.type === 'current')
      return [currentAt(session.events, at, event, happened)];

    return (STRUCTURE.has(event.type) ? shown : happened)(event) ? [event] : [];
  });

  const now = session.timeOrigin + at;

  const spans = session.spans
    ?.filter((span) => span.startTime <= now)
    .map(({ endTime, ...span }) =>
      endTime !== undefined && endTime <= now ? { ...span, endTime } : span,
    );

  return { ...session, events, t: at, ...(spans && { spans }) };
};

/** The log entry an event opens; an invalid target has no id of its own, so its entry goes by its event's negated `seq`. */
export const startedBy = (event: RouterEvent): number | undefined => {
  if (event.type === 'transition') return event.id;

  return event.type === 'invalid' ? -event.seq : undefined;
};

/** The session at a stop, as the transition at `stop` in `txs` left it: everything before the next one started. */
export const stopAt = (
  session: Session,
  txs: readonly Tx[],
  stop: number,
): Session => {
  const next = txs[stop + 1]?.id;

  const start =
    next === undefined
      ? undefined
      : session.events.find((event) => startedBy(event) === next);

  return start ? sessionAt(session, start.t, start.seq - 1) : session;
};
