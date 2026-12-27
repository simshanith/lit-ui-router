import { describe, expect, it } from 'vitest';
import { Effect, type Scope } from 'effect';

import {
  go,
  onBefore,
  onStart,
  redirect,
  resolve,
  type ResolveTransition,
} from '../index.js';
import {
  hookRouters,
  makeSignal,
  openScope,
  outcomeOfGo,
  resolveRouters,
  type TestRouter,
} from './hook-routers.js';
import { tick } from './test-utils.js';

type Fate = 'succeeds' | 'throws' | 'aborts' | 'redirects';

/** What the newer `go` ends with, then the older one, and whether the older one's hook was interrupted. */
const fates: readonly (readonly [Fate, string, string, boolean])[] = [
  ['succeeds', 'at a', 'at a', true],
  ['throws', 'TransitionError', 'at a', false],
  ['aborts', 'TransitionAborted', 'at a', false],
  ['redirects', 'at b', 'TransitionSuperseded', true],
];

/** An `onStart` hook that settles the first transition reaching it, synchronously; returns the count of its runs. */
async function settleOnStart(
  router: TestRouter,
  fate: Fate,
  register: (effect: Effect.Effect<void, never, Scope.Scope>) => Promise<void>,
): Promise<() => number> {
  let starts = 0;

  if (fate === 'redirects') {
    // The structural plain hook has no redirect to return; an Effect that is already done settles as synchronously.
    await register(
      onStart(router, { to: 'a' }, () => {
        starts += 1;

        return Effect.succeed(redirect('b'));
      }),
    );
  } else {
    router.transitionService.onStart({ to: 'a' }, () => {
      starts += 1;

      if (starts > 1 || fate === 'succeeds') return undefined;

      if (fate === 'throws') throw new Error('denied');

      return false;
    });
  }

  return () => starts;
}

for (const [name, createRouter] of hookRouters) {
  describe(`two gos to the same target, the older in an Effect onBefore (${name})`, () => {
    for (const [fate, newerEnd, olderEnd, isInterrupted] of fates) {
      it.each([0, 3, 4, 40])(
        `gives the older one ${olderEnd} when the newer one's onStart ${fate}, with %i more onBefore hooks queued`,
        async (extraHooks) => {
          const router = createRouter();
          const started = makeSignal();
          const gate = makeSignal();
          let runs = 0;
          let enters = 0;
          let interrupted = false;
          const reg = openScope();

          await reg.run(
            onBefore(router, { to: 'a' }, () =>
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
            ),
          );

          for (let index = 0; index < extraHooks; index += 1) {
            router.transitionService.onBefore({ to: 'a' }, () => undefined, {
              priority: -1,
            });
          }

          const starts = await settleOnStart(router, fate, reg.run);
          router.transitionService.onEnter({ entering: 'a' }, () => {
            enters += 1;
          });

          const older = outcomeOfGo(router, 'a');
          await started.wait();
          await tick();

          expect(await outcomeOfGo(router, 'a')).toBe(newerEnd);
          await tick();
          expect(interrupted).toBe(isInterrupted);

          // Only a newer one that failed leaves the older hook to answer.
          await Effect.runPromise(gate.trigger);

          expect(await older).toBe(olderEnd);
          expect(starts()).toBe(isInterrupted ? 1 : 2);
          expect(enters).toBe(fate === 'redirects' ? 0 : 1);

          await reg.close();
        },
      );
    }

    it('resolves a plain older navigation where the newer one landed, with no go running', async () => {
      const router = createRouter();
      const reg = openScope();
      const started = makeSignal();
      await router.stateService.go('home');
      let runs = 0;

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          ++runs === 1
            ? Effect.flatMap(started.trigger, () => Effect.never)
            : Effect.void,
        ),
      );

      const landed: (string | undefined)[] = [];

      const older = router.stateService
        .go('a')
        .then(() => landed.push(router.globals.current?.name));

      await started.wait();
      router.transitionService.onStart({ to: 'a' }, () => tick());
      const newer = router.stateService.go('a');
      await tick();
      expect(landed).toEqual([]);

      await newer;
      await older;
      expect(landed).toEqual(['a']);

      await reg.close();
    });

    it('follows a redirect settled as ignored for a navigation created before the go', async () => {
      const router = createRouter();
      const reg = openScope();
      const redirecting = makeSignal();
      const held = makeSignal();
      let toB = 0;

      await reg.run(
        onStart(router, { to: 'a' }, () =>
          Effect.promise(() => redirecting.wait()).pipe(
            Effect.map(() => redirect('b')),
          ),
        ),
      );
      await reg.run(
        onBefore(router, { to: 'b' }, (transition) =>
          transition.redirectedFrom() ? Effect.never : Effect.void,
        ),
      );
      router.transitionService.onBefore({ to: 'b' }, (transition) => {
        if (transition.redirectedFrom()) return undefined;
        toB += 1;

        return held.wait();
      });

      router.stateService.go('a').catch(() => {});
      await tick();
      const newer = router.stateService.go('b');
      const followed = outcomeOfGo(router, 'a');
      await Effect.runPromise(redirecting.trigger);
      await tick();
      await Effect.runPromise(held.trigger);
      await newer;

      expect(await followed).toBe('at b');
      expect(toB).toBe(1);

      await reg.close();
    });

    it('lets a go follow the router through a facade over it', async () => {
      const router = createRouter();
      const reg = openScope();
      const started = makeSignal();
      let runs = 0;

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          ++runs === 1
            ? Effect.flatMap(started.trigger, () => Effect.never)
            : Effect.void,
        ),
      );

      const facade = {
        globals: router.globals,
        stateRegistry: router.stateRegistry,
        stateService: router.stateService,
        transitionService: router.transitionService,
      };

      const older = Effect.runPromise(
        go(facade, 'a').pipe(Effect.map((route) => route.current?.name)),
      );

      await started.wait();

      expect(await outcomeOfGo(router, 'a')).toBe('at a');
      expect(await older).toBe('a');

      await reg.close();
    });
  });
}

type Reading = 'swallows' | 'propagates' | 'prefetches';

const readings: readonly Reading[] = ['swallows', 'propagates', 'prefetches'];

for (const [name, createRouter] of resolveRouters) {
  describe(`two gos to the same target, the older reading an Effect resolve in a plain onBefore (${name})`, () => {
    /** The first navigation's hook reads `user`, whose first run waits for `gate`. */
    const setUp = async (reading: Reading, fate: Fate) => {
      const router = createRouter();
      const started = makeSignal();
      const gate = makeSignal();
      const busy = makeSignal();
      let resolves = 0;
      let hooks = 0;
      let interrupted = false;
      const reg = openScope();

      await reg.run(
        resolve(
          router,
          'a',
          'user',
          () =>
            ++resolves === 1
              ? Effect.flatMap(started.trigger, () =>
                  Effect.promise(() => gate.wait()),
                ).pipe(
                  Effect.as('user'),
                  Effect.onInterrupt(() =>
                    Effect.sync(() => {
                      interrupted = true;
                    }),
                  ),
                )
              : Effect.succeed('user'),
          { policy: { when: 'EAGER' } },
        ),
      );

      router.transitionService.onBefore({ to: 'a' }, (transition) => {
        const first = ++hooks === 1;

        // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
        const user = (transition as ResolveTransition)
          .injector()
          .getAsync('user');

        if (reading === 'propagates') return user.then(() => undefined);

        const swallowed = user.then(
          () => undefined,
          () => undefined,
        );

        if (reading === 'swallows') return swallowed;

        // The prefetch is not awaited; the older hook is busy with something else.
        return first ? busy.wait() : undefined;
      });

      const starts = await settleOnStart(router, fate, reg.run);

      return {
        router,
        reg,
        started,
        gate,
        busy,
        starts,
        isInterrupted: () => interrupted,
      };
    };

    it.each(readings)(
      'lets the older go make its own attempt when the newer one fails and its hook %s what getAsync answers',
      async (reading) => {
        const { router, reg, started, gate, busy, starts, isInterrupted } =
          await setUp(reading, 'throws');

        const older = outcomeOfGo(router, 'a');
        await started.wait();
        await tick();

        expect(await outcomeOfGo(router, 'a')).toBe('TransitionError');
        await tick();
        expect(isInterrupted()).toBe(false);

        await Effect.runPromise(gate.trigger);
        await Effect.runPromise(busy.trigger);

        expect(await older).toBe('at a');
        expect(starts()).toBe(2);
        expect(router.globals.current?.name).toBe('a');

        await reg.close();
      },
    );

    it.each(readings)(
      'lands the older go where the newer one succeeded when its hook %s what getAsync rejects with',
      async (reading) => {
        const { router, reg, started, busy, isInterrupted } = await setUp(
          reading,
          'succeeds',
        );

        let enters = 0;
        router.transitionService.onEnter({ entering: 'a' }, () => {
          enters += 1;
        });

        const older = outcomeOfGo(router, 'a');
        await started.wait();
        await tick();

        expect(await outcomeOfGo(router, 'a')).toBe('at a');
        expect(isInterrupted()).toBe(true);
        await Effect.runPromise(busy.trigger);

        expect(await older).toBe('at a');
        // A hook that goes on lets the older one start; its cancelled resolve stops it there.
        expect(enters).toBe(1);
        expect(router.globals.current?.name).toBe('a');

        await reg.close();
      },
    );

    it.each([false, true])(
      'fails a go that follows the older one a plain hook let run on after the router left, with another go running: %s',
      async (isOtherRunning) => {
        const router = createRouter();
        const reg = openScope();
        const started = makeSignal();
        const busy = makeSignal();
        const held = makeSignal();
        const waiting = makeSignal();
        let resolves = 0;
        let hooks = 0;
        let isHolding = false;
        await router.stateService.go('home');

        await reg.run(
          resolve(
            router,
            'a',
            'user',
            () =>
              ++resolves === 1
                ? Effect.flatMap(started.trigger, () => Effect.never)
                : Effect.succeed('user'),
            { policy: { when: 'LAZY' } },
          ),
        );
        router.transitionService.onBefore({ to: 'a' }, (transition) => {
          if (++hooks > 1) return undefined;

          // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
          (transition as ResolveTransition)
            .injector()
            .getAsync('user')
            .catch(() => {});

          return busy.wait();
        });
        router.transitionService.onBefore({ to: 'b' }, () => waiting.wait());
        router.transitionService.onStart({ to: 'a' }, () =>
          isHolding ? held.wait() : undefined,
        );

        const other = isOtherRunning ? outcomeOfGo(router, 'b') : undefined;
        await tick();

        const older = router.stateService.go('a').then(
          () => 'resolved',
          () => 'rejected',
        );

        await started.wait();
        await router.stateService.go('a');
        await router.stateService.go('home');

        // The older one starts only now, and stops on the resolve cancelled for the newer one.
        isHolding = true;
        await Effect.runPromise(busy.trigger);
        await tick();
        const follower = outcomeOfGo(router, 'a');
        await tick();
        await Effect.runPromise(held.trigger);

        expect(await follower).toBe('TransitionSuperseded');
        expect(await older).toBe('resolved');
        expect(router.globals.current?.name).toBe('home');

        await Effect.runPromise(waiting.trigger);
        await other;
        await reg.close();
      },
    );

    it.each([
      ['stays', [], 'at a', 'a'],
      ['reloads the target', [['a', { reload: true }]], 'at a', 'a'],
      ['leaves and comes back', [['home'], ['a']], 'at a', 'a'],
      ['leaves', [['home']], 'TransitionSuperseded', 'home'],
    ] as const)(
      'answers the older go a plain hook let run on by where the router is, when it %s',
      async (_, moves, outcome, state) => {
        const router = createRouter();
        const reg = openScope();
        const started = makeSignal();
        const busy = makeSignal();
        let resolves = 0;
        let hooks = 0;
        let starts = 0;
        await router.stateService.go('home');

        await reg.run(
          resolve(
            router,
            'a',
            'user',
            () =>
              ++resolves === 1
                ? Effect.flatMap(started.trigger, () => Effect.never)
                : Effect.succeed('user'),
            { policy: { when: 'LAZY' } },
          ),
        );
        router.transitionService.onBefore({ to: 'a' }, (transition) => {
          if (++hooks > 1) return undefined;

          // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
          (transition as ResolveTransition)
            .injector()
            .getAsync('user')
            .catch(() => {});

          return busy.wait();
        });

        const older = outcomeOfGo(router, 'a');
        await started.wait();
        await router.stateService.go('a');

        for (const [to, options] of moves) {
          await router.stateService.go(to, {}, options);
        }

        router.transitionService.onStart({ to: 'a' }, () => {
          starts += 1;
        });
        await Effect.runPromise(busy.trigger);

        expect(await older).toBe(outcome);
        expect(router.globals.current?.name).toBe(state);
        // The older one starts, and stops on the resolve cancelled for the newer one.
        expect(starts).toBe(1);

        await reg.close();
      },
    );

    it('ends as its own navigation did when the newer one failed', async () => {
      const router = createRouter();
      const started = makeSignal();
      const busy = makeSignal();
      const reg = openScope();

      await reg.run(
        resolve(
          router,
          'a',
          'user',
          () => Effect.flatMap(started.trigger, () => Effect.never),
          { policy: { when: 'LAZY', async: 'NOWAIT' } },
        ),
      );

      let befores = 0;
      router.transitionService.onBefore({ to: 'a' }, (transition) => {
        if (++befores > 1) return undefined;

        // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
        (transition as ResolveTransition)
          .injector()
          .getAsync('user')
          .catch(() => {});

        return busy.wait();
      });

      router.stateRegistry.register({ name: 'shell', abstract: true });
      let starts = 0;
      await reg.run(
        onStart(router, { to: 'a' }, () =>
          ++starts === 1 ? Effect.succeed(redirect('shell')) : Effect.void,
        ),
      );
      router.transitionService.onStart({ to: 'a' }, () => {
        // Worded as the newer one's failure, which only that one may be reported as.
        throw new Error("Cannot transition to abstract state 'shell'");
      });

      const older = outcomeOfGo(router, 'a');
      await started.wait();

      expect(await outcomeOfGo(router, 'a')).toBe('TransitionInvalid');
      await Effect.runPromise(busy.trigger);

      expect(await older).toBe('TransitionError');
      expect(starts).toBe(2);

      await reg.close();
    });
  });
}
