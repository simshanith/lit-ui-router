import { describe, expect, it } from 'vitest';
import * as RejectType from '@repo/transition-status/transition-reject-type';
import { Effect } from 'effect';

import {
  onBefore,
  onEnter,
  onFinish,
  onStart,
  resolve,
  type HookTransition,
  type ResolveRouter,
  type ResolveTransition,
} from '../index.js';
import {
  openScope,
  outcomeOfGo,
  outcomeOfPlainGo,
  resolveRouters,
  type TestRouter,
} from './hook-routers.js';
import { tick } from './test-utils.js';

const effectHooks = { onBefore, onStart, onEnter, onFinish };

/** The axes an arrangement is picked along; `moments` and `manners` follow. */
const axes = {
  phases: ['onBefore', 'onStart', 'onEnter', 'onFinish'],
  targets: ['b', 'a'],
  fates: ['succeeds', 'fails in its onStart', 'is refused'],
  waits: ['WAIT', 'NOWAIT'],
  whens: ['LAZY', 'EAGER'],
  counts: [1, 2],
  callers: ['go', 'stateService.go'],
} as const;

const { phases, targets, fates, waits, whens, counts, callers } = axes;

/** When the hook reads the resolves: before the newer navigation is asked for, while it runs, or once it has settled. */
const moments = ['before', 'during', 'after'] as const;

/** What the hook does with the reads: awaits them, awaits them all and swallows, or leaves them unawaited; the last two then wait on. */
const manners = ['passes on', 'swallows', 'ignores'] as const;

/** Who reads the resolves: the router alone, or a plain or Effect hook in a phase of the older navigation. */
const readers = [
  { by: 'the router', phase: undefined },
  ...phases.map((phase) => ({ by: 'a plain hook', phase }) as const),
  ...phases.map((phase) => ({ by: 'an Effect hook', phase }) as const),
] as const;

type Reader = (typeof readers)[number];

interface Arrangement {
  readonly target: (typeof targets)[number];
  readonly fate: (typeof fates)[number];
  readonly reader: Reader;
  readonly wait: (typeof waits)[number];
  readonly when: (typeof whens)[number];
  readonly count: (typeof counts)[number];
  readonly moment: (typeof moments)[number];
  readonly manner: (typeof manners)[number];
  readonly caller: (typeof callers)[number];
}

/** A gate a test opens, in place of a timer. */
function makeGate() {
  let open = (): void => {};

  const opened = new Promise<void>((settle) => {
    open = settle;
  });

  return { open, opened };
}

/** How the older navigation to `a` must end, as `go` reports it, and the state the router ends on. */
function expected({
  target,
  fate,
  reader,
  wait,
  moment,
  manner,
}: Arrangement): readonly [string, string] {
  const isNewerElsewhere = target === 'b';
  const landsNewer = isNewerElsewhere && fate === 'succeeds';

  // Nothing holds it: it lands before the newer navigation is asked for.
  if (!reader.phase && wait === 'NOWAIT')
    return ['at a', landsNewer ? 'b' : 'a'];

  // Started, a newer start supersedes it, whatever becomes of the newer one; one to the same target is ignored for it.
  if (reader.phase !== 'onBefore') {
    if (!isNewerElsewhere || fate === 'is refused') return ['at a', 'a'];

    return ['TransitionSuperseded', landsNewer ? 'b' : 'home'];
  }

  // Still in `onBefore`: only a newer navigation that succeeded elsewhere stops it.
  if (!landsNewer) return ['at a', 'a'];

  if (reader.by === 'an Effect hook') return ['TransitionSuperseded', 'b'];

  // The newer one found nothing of it to cancel.
  if (moment === 'after') return ['at a', 'a'];

  return [
    manner === 'passes on' ? 'TransitionSuperseded' : 'TransitionAborted',
    'b',
  ];
}

/** The type the router's own promise rejects with, by the tag `go` fails with. */
function typeOf(tag: string): string | number {
  if (tag === 'TransitionSuperseded') return RejectType.SUPERSEDED;

  return tag === 'TransitionAborted' ? RejectType.ABORTED : 'resolved';
}

/** Runs one arrangement, and says how it differs from what is expected, if it does. */
async function mismatchOf(
  router: TestRouter & ResolveRouter,
  arrangement: Arrangement,
): Promise<string | undefined> {
  const { target, fate, reader, wait, when, count, moment, manner, caller } =
    arrangement;

  const reg = openScope();
  const reading = makeGate();
  const held = makeGate();
  const newerHeld = makeGate();
  const loading = makeGate();
  const tokens = ['one', 'two'].slice(0, count);
  let older: HookTransition | undefined;
  let starts = 0;
  await router.stateService.go('home');

  router.transitionService.onBefore(
    {},
    (transition) => {
      older ??= transition;
    },
    { priority: 10_000 },
  );
  router.transitionService.onStart({ to: 'a' }, (transition) => {
    if (transition === older) starts += 1;
  });

  for (const token of tokens) {
    await reg.run(
      resolve(
        router,
        'a',
        token,
        (transition) =>
          transition === older
            ? Effect.promise(() => loading.opened)
            : Effect.void,
        { policy: { when, async: wait } },
      ),
    );
  }

  const read = async (transition: HookTransition): Promise<void> => {
    await reading.opened;
    // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
    const injector = (transition as ResolveTransition).injector();
    const reads = tokens.map((token) => injector.getAsync(token));

    if (manner === 'passes on') {
      await Promise.all(reads);

      return;
    }

    if (manner === 'swallows') await Promise.allSettled(reads);
    else reads.forEach((pending) => void pending.catch(() => {}));

    await held.opened;
  };

  if (reader.by === 'a plain hook') {
    router.transitionService[reader.phase](
      { to: 'a' },
      (transition) => (transition === older ? read(transition) : undefined),
      { priority: 5000 },
    );
  } else if (reader.by === 'an Effect hook') {
    await reg.run(
      effectHooks[reader.phase](
        router,
        { to: 'a' },
        (transition) =>
          transition === older
            ? Effect.promise(() => read(transition))
            : Effect.void,
        { priority: 5000 },
      ),
    );
  }

  if (fate === 'is refused') {
    router.transitionService.onBefore({}, (transition) =>
      transition === older ? undefined : false,
    );
  } else {
    router.transitionService.onStart({}, async (transition) => {
      if (transition === older) return;

      await newerHeld.opened;

      if (fate !== 'succeeds') throw new Error('refused late');
    });
  }

  const outcome =
    caller === 'go' ? outcomeOfGo(router, 'a') : outcomeOfPlainGo(router, 'a');

  await tick();

  if (moment === 'before') reading.open();

  await tick();
  const newer = router.stateService.go(target).catch(() => {});
  await tick();

  if (moment === 'during') reading.open();

  await tick();
  newerHeld.open();
  await tick();
  reading.open();
  await tick();
  held.open();
  await tick();
  loading.open();
  await newer;

  const [tag, state] = expected(arrangement);
  const wanted = caller === 'go' ? tag : typeOf(tag);
  const got = await outcome;
  const at = router.globals.current?.name;
  const isStarted = starts > 0;
  await reg.close();

  if (
    got === wanted &&
    at === state &&
    !(isStarted && tag === 'TransitionAborted')
  ) {
    return undefined;
  }

  return `${wait} ${when} x${count}, read ${moment}, ${manner}, ${caller}: ${String(got)} on ${at}${isStarted ? ', started' : ''}; expected ${String(wanted)} on ${state}`;
}

for (const [name, createRouter] of resolveRouters) {
  describe(`an older navigation with Effect resolves, and a newer one (${name})`, () => {
    for (const target of targets) {
      for (const fate of fates) {
        it.each(readers)(
          `ends as the rule says when the newer one, to ${target}, ${fate}: resolves read by $by in $phase`,
          async (reader) => {
            const arrangements: Arrangement[] = [];

            for (const wait of waits) {
              for (const when of whens) {
                for (const count of counts) {
                  for (const caller of callers) {
                    // The router reads at its own moment, in its own manner.
                    for (const moment of reader.phase
                      ? moments
                      : (['before'] as const)) {
                      for (const manner of reader.phase
                        ? manners
                        : (['passes on'] as const)) {
                        arrangements.push({
                          target,
                          fate,
                          reader,
                          wait,
                          when,
                          count,
                          moment,
                          manner,
                          caller,
                        });
                      }
                    }
                  }
                }
              }
            }

            // Each on a router of its own, so they run side by side.
            const mismatches = await Promise.all(
              arrangements.map((arrangement) =>
                mismatchOf(createRouter(), arrangement),
              ),
            );

            expect(mismatches.filter(Boolean)).toEqual([]);
          },
        );
      }
    }
  });
}
