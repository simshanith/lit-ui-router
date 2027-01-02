import { expect, it } from 'vitest';
import { memoryLocationPlugin, servicesPlugin, UIRouter } from '@uirouter/core';

import { record } from '../index.ts';
import type { RouterEvent, Session, SpanRecord } from '../schema.ts';
import { replaySpan, sessionAt, stopAt } from '../element/playback.ts';
import { fold } from '../fold.ts';
import { settled } from '../testing.ts';

const recordSession = async (targets: readonly string[]): Promise<Session> => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);

  for (const name of ['a', 'b']) router.stateRegistry.register({ name });

  const recorder = record(router);

  for (const target of targets) await router.stateService.go(target);
  await settled(recorder);

  const session = recorder.session();
  recorder.stop();
  router.dispose();

  return session;
};

const currentOf = (events: readonly RouterEvent[]) =>
  events.find((event) => event.type === 'current');

const successAt = (session: Session, to: string): number => {
  const tx = session.events.find(
    (event) => event.type === 'transition' && event.to === to,
  );

  const result = session.events.find(
    (event) =>
      event.type === 'result' &&
      event.outcome === 'success' &&
      tx?.type === 'transition' &&
      event.id === tx.id,
  );

  if (!result) throw new Error(`no successful transition to ${to}`);

  return result.t;
};

it('spans a session without transitions as the instant it was exported', async () => {
  const session = await recordSession([]);

  expect(replaySpan(session)).toEqual({ start: session.t, end: session.t });
  expect(currentOf(sessionAt(session, session.t).events)).toEqual(
    currentOf(session.events),
  );
});

it('puts the router where the transitions in play had left it', async () => {
  const session = await recordSession(['a', 'b']);
  const { start, end } = replaySpan(session);

  expect(start).toBeLessThan(end);
  expect(currentOf(sessionAt(session, start).events)).toMatchObject({
    name: '',
    t: start,
  });
  expect(
    currentOf(sessionAt(session, successAt(session, 'a')).events),
  ).toMatchObject({ name: 'a' });
  expect(currentOf(sessionAt(session, end).events)).toMatchObject({
    name: 'b',
    t: end,
  });
});

it('keeps the shape from the start and the events up to the playhead', async () => {
  const session = await recordSession(['a', 'b']);
  const at = successAt(session, 'a');
  const { events } = sessionAt(session, at);

  expect(events.filter((event) => event.type === 'states')).toHaveLength(1);
  expect(
    events.every(
      (event) =>
        event.type === 'states' ||
        event.type === 'config' ||
        event.type === 'views' ||
        event.t <= at,
    ),
  ).toBe(true);
  expect(
    events.some((event) => event.type === 'transition' && event.to === 'b'),
  ).toBe(false);
});

it('drops spans not yet started and reopens the ones still running at the playhead', async () => {
  const recorded = await recordSession(['a']);
  const { timeOrigin } = recorded;

  const span = (
    spanId: string,
    startTime: number,
    endTime?: number,
  ): SpanRecord => ({
    traceId: 't',
    spanId,
    name: spanId,
    startTime: timeOrigin + startTime,
    ...(endTime !== undefined && { endTime: timeOrigin + endTime }),
  });

  const session: Session = {
    ...recorded,
    spans: [
      span('done', 10, 20),
      span('running', 10, 40),
      span('open', 10),
      span('later', 50, 60),
    ],
  };

  const spans = sessionAt(session, 30).spans ?? [];

  expect(spans.map((s) => [s.spanId, s.endTime])).toEqual([
    ['done', timeOrigin + 20],
    ['running', undefined],
    ['open', undefined],
  ]);
  expect(sessionAt(recorded, 30)).not.toHaveProperty('spans');
});

const txsOf = (session: Session) => fold(session.events).txs;

it('stops just before the next transition starts, by order and not by clock', async () => {
  const recorded = await recordSession(['a', 'b', 'a']);

  // Firefox rounds its clock, so events either side of a stop can share a time.
  const session: Session = {
    ...recorded,
    events: recorded.events.map((event) => ({ ...event, t: 5 })),
  };

  const stops = txsOf(session);

  const shown = stops.map((_tx, stop) => {
    const { current, txs } = fold(stopAt(session, stops, stop).events);

    return [current.name, txs.map((tx) => tx.result?.outcome)];
  });

  expect(shown).toEqual([
    ['a', ['success']],
    ['b', ['success', 'success']],
    ['a', ['success', 'success', 'success']],
  ]);
});

it('shows the states snapshot each stop had, and the earliest one before any', async () => {
  const recorded = await recordSession(['a', 'b']);
  const states = recorded.events.find((event) => event.type === 'states')!;

  const second = recorded.events.findLast(
    (event) => event.type === 'transition',
  )!;

  const last = Math.max(...recorded.events.map((event) => event.seq));

  const session: Session = {
    ...recorded,
    events: [
      ...recorded.events.filter((event) => event.type !== 'states'),
      { ...states, states: states.states.slice(0, 1), seq: second.seq - 0.5 },
      { ...states, seq: last + 1 },
    ],
  };

  const count = (stop: number) =>
    fold(stopAt(session, txsOf(session), stop).events).states.length;

  expect(count(0)).toBe(1);
  expect(count(1)).toBe(2);

  const latest: Session = {
    ...session,
    events: session.events.filter(
      (event) => event.type !== 'states' || event.seq > last,
    ),
  };

  expect(fold(stopAt(latest, txsOf(latest), 0).events).states).toHaveLength(2);
});
