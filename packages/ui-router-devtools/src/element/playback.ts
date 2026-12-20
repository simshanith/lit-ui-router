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
  snapshot: CurrentEvent | undefined,
): CurrentEvent | undefined => {
  const succeeded = new Set(
    events.flatMap((event) =>
      event.type === 'result' && event.outcome === 'success' && event.t <= at
        ? [event.id]
        : [],
    ),
  );

  const transitions = events.flatMap((event) =>
    event.type === 'transition' ? [event] : [],
  );

  const last = transitions.findLast((tx) => succeeded.has(tx.id));
  const first = transitions[0];

  if (!snapshot || (!last && !first)) return snapshot;

  return last
    ? { ...snapshot, t: at, name: last.to, params: last.toParams }
    : { ...snapshot, t: at, name: first.from, params: first.fromParams };
};

/** The session as it stood at `at` on its event clock: what had happened by then, with spans cut where they had got to. */
export const sessionAt = (session: Session, at: number): Session => {
  const snapshot = session.events.find(
    (event): event is CurrentEvent => event.type === 'current',
  );

  const current = currentAt(session.events, at, snapshot);

  const events = session.events.flatMap((event): RouterEvent[] => {
    if (event.type === 'current') return current ? [current] : [];

    return STRUCTURE.has(event.type) || event.t <= at ? [event] : [];
  });

  const now = session.timeOrigin + at;

  const spans = session.spans
    ?.filter((span) => span.startTime <= now)
    .map(({ endTime, ...span }) =>
      endTime !== undefined && endTime <= now ? { ...span, endTime } : span,
    );

  return { ...session, events, t: at, ...(spans && { spans }) };
};
