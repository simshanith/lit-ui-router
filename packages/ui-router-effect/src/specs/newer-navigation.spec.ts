import { describe, expect, it } from 'vitest';
import * as RejectType from '@repo/transition-status/transition-reject-type';
import { Effect, Exit } from 'effect';

import {
  abort,
  go,
  type HookTransition,
  onBefore,
  onStart,
  redirect,
  resolve,
  type ResolveTransition,
  snapshotRoute,
} from '../index.js';
import {
  hookRouters,
  makeSignal,
  openScope,
  outcomeOfGo,
  outcomeOfPlainGo,
  resolveRouters,
  type TestRouter,
} from './hook-routers.js';
import { tick } from './test-utils.js';

type Holder = 'an Effect hook' | 'a plain hook';

const holders: readonly Holder[] = ['an Effect hook', 'a plain hook'];

type Scope = ReturnType<typeof openScope>;

/** An `onBefore` hook of `holder`'s kind that holds the first navigation to `to` until `gate`, then gives `answer`. */
async function hold(
  router: TestRouter,
  reg: Scope,
  holder: Holder,
  to: string,
  options: { readonly priority?: number } = {},
) {
  const started = makeSignal();
  const gate = makeSignal();
  let runs = 0;
  let interrupted = false;

  if (holder === 'an Effect hook') {
    await reg.run(
      onBefore(
        router,
        { to },
        () =>
          ++runs === 1
            ? Effect.flatMap(started.trigger, () =>
                Effect.promise(() => gate.wait()),
              ).pipe(
                Effect.onInterrupt(() =>
                  Effect.sync(() => {
                    interrupted = true;
                  }),
                ),
              )
            : Effect.void,
        options,
      ),
    );
  } else {
    router.transitionService.onBefore(
      { to },
      async () => {
        if (++runs > 1) return;

        await Effect.runPromise(started.trigger);
        await gate.wait();
      },
      options,
    );
  }

  return {
    started: started.wait,
    release: () => Effect.runPromise(gate.trigger),
    isInterrupted: () => interrupted,
  };
}

type Fate =
  | 'succeeds'
  | 'fails in its onStart'
  | 'is refused in its own onBefore'
  | 'is still in flight as the hook finishes';

/** A navigation to `b` that meets `fate`; `land` lets one in flight finish. */
function newerTo(router: TestRouter, fate: Fate) {
  const entering = makeSignal();
  const gate = makeSignal();

  if (fate === 'fails in its onStart') {
    router.transitionService.onStart({ to: 'b' }, () => {
      throw new Error('denied');
    });
  } else if (fate === 'is refused in its own onBefore') {
    router.transitionService.onBefore({ to: 'b' }, () => false);
  } else if (fate === 'is still in flight as the hook finishes') {
    router.transitionService.onEnter({ entering: 'b' }, async () => {
      await Effect.runPromise(entering.trigger);
      await gate.wait();
    });
  }

  return {
    /** Starts it, and waits until it has met its fate; an async function can't return the pending outcome bare. */
    run: async (): Promise<{ readonly outcome: Promise<string> }> => {
      const outcome = outcomeOfGo(router, 'b');

      if (fate === 'is still in flight as the hook finishes') {
        await entering.wait();
      } else {
        await outcome;
      }

      await tick();

      return { outcome };
    },
    land: () => Effect.runPromise(gate.trigger),
  };
}

/** Each fate of the newer navigation: its `go`'s end, then the older `go`'s end and the router's state per holder. */
const rows: readonly (readonly [
  Fate,
  string,
  Record<Holder, readonly [string, string]>,
])[] = [
  [
    'succeeds',
    'at b',
    {
      'an Effect hook': ['TransitionSuperseded', 'b'],
      // The plain hook's navigation finishes once it lets go, and moves the router.
      'a plain hook': ['at a', 'a'],
    },
  ],
  [
    'fails in its onStart',
    'TransitionError',
    { 'an Effect hook': ['at a', 'a'], 'a plain hook': ['at a', 'a'] },
  ],
  [
    'is refused in its own onBefore',
    'TransitionAborted',
    { 'an Effect hook': ['at a', 'a'], 'a plain hook': ['at a', 'a'] },
  ],
  [
    // The older one starts last, so the router supersedes the newer one.
    'is still in flight as the hook finishes',
    'TransitionSuperseded',
    { 'an Effect hook': ['at a', 'a'], 'a plain hook': ['at a', 'a'] },
  ],
];

for (const [name, createRouter] of hookRouters) {
  describe(`an older go that an onBefore hook holds as a newer navigation runs (${name})`, () => {
    for (const [fate, newerEnd, olderEnds] of rows) {
      it.each(holders)(
        `ends as its hook decides unless the newer one has succeeded: it ${fate}, %s holds`,
        async (holder) => {
          const router = createRouter();
          const reg = openScope();
          await router.stateService.go('home');
          const held = await hold(router, reg, holder, 'a');
          const newer = newerTo(router, fate);

          const older = outcomeOfGo(router, 'a');
          await held.started();
          const { outcome: newerOutcome } = await newer.run();

          expect(held.isInterrupted()).toBe(
            fate === 'succeeds' && holder === 'an Effect hook',
          );

          await held.release();
          const [olderEnd, state] = olderEnds[holder];

          expect(await older).toBe(olderEnd);
          await newer.land();
          expect(await newerOutcome).toBe(newerEnd);
          expect(router.globals.current?.name).toBe(state);

          await reg.close();
        },
      );
    }

    it.each([
      ['passes', Effect.void, 'at a'],
      ['redirects', Effect.succeed(redirect('login')), 'at login'],
      ['refuses', Effect.succeed(abort()), 'TransitionAborted'],
    ] as const)(
      'honours an Effect guard that %s after the newer navigation failed',
      async (_, answer, expected) => {
        const router = createRouter();
        const reg = openScope();
        const started = makeSignal();
        const gate = makeSignal();
        await router.stateService.go('home');

        await reg.run(
          onBefore(router, { to: 'a' }, () =>
            Effect.flatMap(started.trigger, () =>
              Effect.promise(() => gate.wait()),
            ).pipe(Effect.flatMap(() => answer)),
          ),
        );
        const newer = newerTo(router, 'fails in its onStart');

        const older = outcomeOfGo(router, 'a');
        await started.wait();

        expect(await (await newer.run()).outcome).toBe('TransitionError');
        await Effect.runPromise(gate.trigger);

        expect(await older).toBe(expected);

        await reg.close();
      },
    );

    it.each([
      ['go', 'TransitionSuperseded'],
      // Settled as ignored instead, the router's own promise would resolve.
      ['stateService.go', RejectType.SUPERSEDED],
    ] as const)(
      'supersedes the older navigation although a third one to its target started as the newer one succeeded: %s',
      async (caller, outcome) => {
        const router = createRouter();
        const reg = openScope();
        const started = makeSignal();
        const held = makeSignal();
        let runs = 0;
        let third: Promise<unknown> | undefined;
        await router.stateService.go('home');

        await reg.run(
          onBefore(router, { to: 'a' }, () =>
            ++runs === 1
              ? Effect.flatMap(started.trigger, () => Effect.never)
              : Effect.void,
          ),
        );
        router.transitionService.onStart({ to: 'a' }, () => held.wait());
        // Ahead of the hook that settles the older one: with synchronous `onBefore` hooks this one is in flight at once.
        router.transitionService.onSuccess(
          { to: 'b' },
          () => {
            third = router.stateService.go('a');
          },
          { priority: Number.MAX_VALUE },
        );

        const older =
          caller === 'go'
            ? outcomeOfGo(router, 'a')
            : outcomeOfPlainGo(router, 'a');

        await started.wait();

        expect(await outcomeOfGo(router, 'b')).toBe('at b');
        expect(await older).toBe(outcome);

        await Effect.runPromise(held.trigger);
        await third;
        expect(router.globals.current?.name).toBe('a');

        await reg.close();
      },
    );

    for (const first of holders) {
      for (const second of holders) {
        it.each([1, 2] as const)(
          `goes by the hook running as the newer one succeeds: ${first} then ${second}, during hook %i`,
          async (during) => {
            const router = createRouter();
            const reg = openScope();
            await router.stateService.go('home');
            const one = await hold(router, reg, first, 'a', { priority: 1 });
            const two = await hold(router, reg, second, 'a');

            const newer = newerTo(
              router,
              during === 1
                ? 'succeeds'
                : 'is still in flight as the hook finishes',
            );

            const older = outcomeOfGo(router, 'a');
            await one.started();
            const { outcome: newerOutcome } = await newer.run();

            if (during === 2) {
              await one.release();
              await two.started();
              await newer.land();
              expect(await newerOutcome).toBe('at b');
            }

            await one.release();
            await tick();
            await two.release();

            const running = during === 1 ? first : second;

            expect(await older).toBe(
              running === 'an Effect hook' ? 'TransitionSuperseded' : 'at a',
            );
            expect(router.globals.current?.name).toBe(
              running === 'an Effect hook' ? 'b' : 'a',
            );

            await reg.close();
          },
        );
      }
    }
  });

  describe(`a go to the current state that an onBefore hook holds (${name})`, () => {
    /** The README's recipe: the route the router is at, once it has dealt with `home`. */
    const stay = (router: TestRouter) =>
      go(router, 'home').pipe(
        Effect.catchTag('TransitionSuperseded', () =>
          Effect.sync(() => snapshotRoute(router)),
        ),
        Effect.map((route) => route.current?.name),
      );

    type Newer = 'wins' | 'is in flight' | 'fails' | 'reloads' | 'comes back';

    const fateOf: Record<Newer, Fate> = {
      wins: 'succeeds',
      'is in flight': 'is still in flight as the hook finishes',
      fails: 'fails in its onStart',
      reloads: 'succeeds',
      'comes back': 'succeeds',
    };

    /** What `stay` returns, then where the router ends up: alike for both kinds of hook. */
    const recipe: readonly (readonly [Newer, string, string])[] = [
      ['wins', 'b', 'b'],
      // The router aborts what is in flight for a navigation to where it is.
      ['is in flight', 'home', 'home'],
      ['fails', 'home', 'home'],
      ['reloads', 'home', 'home'],
      ['comes back', 'home', 'home'],
    ];

    for (const [newer, returned, ends] of recipe) {
      it.each(holders)(
        `returns the route the router is at from the stay recipe when the newer navigation ${newer}, %s holding`,
        async (holder) => {
          const router = createRouter();
          const reg = openScope();
          await router.stateService.go('home');
          const held = await hold(router, reg, holder, 'home');

          const other = newerTo(router, fateOf[newer]);

          const staying = Effect.runPromise(stay(router));
          await held.started();

          if (newer === 'reloads') {
            await router.stateService.go('home', undefined, { reload: true });
          } else {
            await other.run();
          }

          if (newer === 'comes back') await router.stateService.go('home');

          await held.release();

          expect(await staying).toBe(returned);
          await other.land();
          await tick();
          expect(router.globals.current?.name).toBe(ends);
          // Its target never needs a start, so no newer navigation's success stops the hook.
          expect(held.isInterrupted()).toBe(false);

          await reg.close();
        },
      );
    }

    it.each(holders)(
      'fails with TransitionSuperseded once the router has moved, %s holding',
      async (holder) => {
        const router = createRouter();
        const reg = openScope();
        await router.stateService.go('home');
        const held = await hold(router, reg, holder, 'home');

        const current = outcomeOfGo(router, 'home');
        await held.started();
        await router.stateService.go('b');
        await held.release();

        expect(await current).toBe('TransitionSuperseded');
        expect(router.globals.current?.name).toBe('b');

        await reg.close();
      },
    );
  });

  describe(`a nested go (${name})`, () => {
    it('supersedes the navigation whose Effect onBefore hook ran it, where a plain hook would go on', async () => {
      const router = createRouter();
      const reg = openScope();
      const seen: HookTransition[] = [];
      const nested: boolean[] = [];
      await router.stateService.go('home');

      await reg.run(
        onBefore(router, { to: 'a' }, (transition) => {
          seen.push(transition);

          return go(router, 'b').pipe(
            Effect.onExit((exit) =>
              Effect.sync(() => nested.push(Exit.isFailure(exit))),
            ),
            Effect.ignore,
          );
        }),
      );

      expect(await outcomeOfGo(router, 'a')).toBe('TransitionSuperseded');
      await tick();
      expect(seen).toHaveLength(1);
      // `b` succeeding cancels the hook, which interrupts the nested go as it is about to return.
      expect(nested).toEqual([true]);
      expect(router.globals.current?.name).toBe('b');

      await reg.close();
    });

    it('is interrupted with the Effect onStart hook that ran it, and aborts what it started', async () => {
      const router = createRouter();
      const reg = openScope();
      const nested: string[] = [];
      await router.stateService.go('home');

      await reg.run(
        onStart(router, { to: 'a' }, () =>
          go(router, 'b').pipe(
            Effect.onInterrupt(() =>
              Effect.sync(() => nested.push('interrupted')),
            ),
            Effect.ignore,
          ),
        ),
      );

      expect(await outcomeOfGo(router, 'a')).toBe('TransitionSuperseded');
      await tick();
      expect(nested).toEqual(['interrupted']);
      expect(router.globals.current?.name).toBe('home');

      await reg.close();
    });
  });
}

for (const [name, createRouter] of resolveRouters) {
  describe(`an older navigation that starts as the newer one succeeds (${name})`, () => {
    it('is left to the router, with the Effect resolve its hook had started', async () => {
      const outcomes: string[] = [];

      // The newer one is past its last hook for a few microtasks; some of these counts of hooks put the older one's start there.
      for (let extra = 0; extra < 16; extra += 1) {
        const router = createRouter();
        const reg = openScope();
        let release = (): void => {};

        const gate = new Promise<void>((settle) => {
          release = settle;
        });

        let runs = 0;
        let isHit = false;
        await router.stateService.go('home');

        await reg.run(
          resolve(
            router,
            'a',
            'user',
            () => Effect.promise(() => tick()).pipe(Effect.as('user')),
            { policy: { when: 'LAZY' } },
          ),
        );
        router.transitionService.onBefore({ to: 'a' }, (transition) => {
          if (++runs > 1) return undefined;

          // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
          (transition as ResolveTransition)
            .injector()
            .getAsync('user')
            .catch(() => {});

          return gate;
        });
        router.transitionService.onFinish({ to: 'b' }, () => release());

        for (let index = 0; index < extra; index += 1) {
          router.transitionService.onFinish({ to: 'b' }, () => undefined, {
            priority: -1,
          });
        }

        router.transitionService.onSuccess({ to: 'b' }, () => {
          isHit = router.globals.transition?.to().name === 'a';
        });

        const older = outcomeOfGo(router, 'a');
        await tick();
        const newer = outcomeOfGo(router, 'b');

        const outcome = await older;

        if (isHit) outcomes.push(`${outcome}, ${await newer}`);

        await reg.close();
      }

      expect(new Set(outcomes)).toEqual(new Set(['at a, at b']));
    });
  });
}

for (const [name, createRouter] of resolveRouters) {
  describe(`an older navigation a plain hook lets run on after its Effect resolve was cancelled (${name})`, () => {
    it.each([
      ['WAIT', 'TransitionSuperseded', 'b'],
      ['NOWAIT', 'at a', 'a'],
    ] as const)(
      'goes on as a plain one would, and takes a navigation in flight with it: %s',
      async (wait, outcome, state) => {
        const router = createRouter();
        const reg = openScope();
        const started = makeSignal();
        const busy = makeSignal();
        const entering = makeSignal();
        const landing = makeSignal();
        let starts = 0;
        await router.stateService.go('home');

        await reg.run(
          resolve(
            router,
            'a',
            'user',
            () => Effect.flatMap(started.trigger, () => Effect.never),
            { policy: { when: 'LAZY', async: wait } },
          ),
        );
        router.transitionService.onBefore({ to: 'a' }, (transition) => {
          // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
          (transition as ResolveTransition)
            .injector()
            .getAsync('user')
            .catch(() => {});

          return busy.wait();
        });
        router.transitionService.onStart({ to: 'a' }, () => {
          starts += 1;
        });
        router.transitionService.onEnter({ entering: 'login' }, async () => {
          await Effect.runPromise(entering.trigger);
          await landing.wait();
        });

        const older = outcomeOfGo(router, 'a');
        await started.wait();

        expect(await outcomeOfGo(router, 'b')).toBe('at b');

        const third = outcomeOfGo(router, 'login');
        await entering.wait();
        await Effect.runPromise(busy.trigger);

        expect(await older).toBe(outcome);

        // The router settles the one it left behind when its hook returns.
        await Effect.runPromise(landing.trigger);

        expect(await third).toBe('TransitionSuperseded');
        expect(router.globals.current?.name).toBe(state);
        expect(starts).toBe(1);

        await reg.close();
      },
    );
  });
}

for (const [name, createRouter] of hookRouters) {
  describe(`two navigations the router cannot compare (${name})`, () => {
    it.each([
      ['the same state', 'dated', 'dated', true],
      ['the same state', 'dated', 'dated', false],
      ['siblings under it', 'dated.x', 'dated.y', true],
      ['siblings under it', 'dated.x', 'dated.y', false],
    ])(
      'are different ones, to %s with a null date parameter (%s to %s, as a go: %s)',
      async (_, olderTo, newerTo, isGo) => {
        const router = createRouter();
        const reg = openScope();
        const started = makeSignal();
        let interrupts = 0;
        let runs = 0;

        router.stateRegistry.register({
          name: 'dated',
          url: '/dated?{day:date}',
          params: { day: { value: null } },
        });
        router.stateRegistry.register({ name: 'dated.x' });
        router.stateRegistry.register({ name: 'dated.y' });
        await router.stateService.go('home');

        await reg.run(
          onBefore(router, { to: olderTo }, () =>
            ++runs === 1
              ? Effect.flatMap(started.trigger, () => Effect.never).pipe(
                  Effect.onInterrupt(() =>
                    Effect.sync(() => {
                      interrupts += 1;
                    }),
                  ),
                )
              : Effect.void,
          ),
        );

        // Settled as ignored, the router's own promise would resolve.
        const older = isGo
          ? outcomeOfGo(router, olderTo)
          : outcomeOfPlainGo(router, olderTo);

        await started.wait();
        await router.stateService.go(newerTo);

        expect(await older).toBe(
          isGo ? 'TransitionSuperseded' : RejectType.SUPERSEDED,
        );
        expect(interrupts).toBe(1);
        expect(router.globals.current?.name).toBe(newerTo);

        await reg.close();
      },
    );
  });
}
