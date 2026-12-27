import { describe, expect, it } from 'vitest';
import * as RejectType from '@repo/transition-status/transition-reject-type';
import { Effect } from 'effect';

import {
  resolve,
  type ResolveRouter,
  type ResolveTransition,
} from '../index.js';
import {
  makeSignal,
  openScope,
  outcomeOfGo,
  outcomeOfPlainGo,
  resolveRouters,
  type TestRouter,
} from './hook-routers.js';
import { tick } from './test-utils.js';

const phases = ['onBefore', 'onStart', 'onEnter', 'onFinish'] as const;

/** Who reads the resolves, how many there are, their policy, and whether a plain hook swallows their rejection and waits on. */
const readings = [...phases, 'the router' as const].flatMap((reader) =>
  [1, 2].flatMap((count) =>
    (['LAZY', 'EAGER'] as const).flatMap((when) =>
      (reader === 'the router' ? [false] : [false, true]).map(
        (isSwallowing) => [reader, count, when, isSwallowing] as const,
      ),
    ),
  ),
);

/** An older navigation to `a` whose Effect resolves never settle; `release` lets a swallowing hook go. */
async function arrange(
  router: TestRouter & ResolveRouter,
  reg: ReturnType<typeof openScope>,
  [reader, count, when, isSwallowing]: (typeof readings)[number],
) {
  const started = makeSignal();
  const held = makeSignal();
  const tokens = ['one', 'two'].slice(0, count);
  await router.stateService.go('home');

  for (const token of tokens) {
    await reg.run(
      resolve(
        router,
        'a',
        token,
        () => Effect.flatMap(started.trigger, () => Effect.never),
        { policy: { when } },
      ),
    );
  }

  if (reader !== 'the router') {
    router.transitionService[reader]({ to: 'a' }, async (transition) => {
      // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
      const injector = (transition as ResolveTransition).injector();

      const reads = Promise.all(
        tokens.map((token) => injector.getAsync(token)),
      );

      if (!isSwallowing) {
        await reads;

        return undefined;
      }

      reads.catch(() => {});

      return held.wait();
    });
  }

  return { started, release: () => Effect.runPromise(held.trigger) };
}

for (const [name, createRouter] of resolveRouters) {
  describe(`an older navigation whose Effect resolves a newer one cancels (${name})`, () => {
    it.each(readings)(
      'ends superseded, also when a plain hook swallowed the cancellation: read by %s, %i resolve(s), %s, swallowing %s',
      async (...reading) => {
        // Once as a `go`, once as the router's own promise.
        for (const by of ['go', 'stateService.go'] as const) {
          const router = createRouter();
          const reg = openScope();
          const { started, release } = await arrange(router, reg, reading);

          const older =
            by === 'go'
              ? outcomeOfGo(router, 'a')
              : outcomeOfPlainGo(router, 'a');

          await started.wait();

          expect(await outcomeOfGo(router, 'b')).toBe('at b');

          await tick();
          await release();

          expect(await older).toBe(
            by === 'go' ? 'TransitionSuperseded' : RejectType.SUPERSEDED,
          );
          expect(router.globals.current?.name).toBe('b');

          await reg.close();
        }
      },
    );

    it('is aborted before it starts when the Scope closes on a resolve a plain onBefore hook swallows', async () => {
      const router = createRouter();
      const reg = openScope();
      const reading = ['onBefore', 1, 'LAZY', true] as const;
      const { started, release } = await arrange(router, reg, reading);
      let starts = 0;

      router.transitionService.onStart({ to: 'a' }, () => {
        starts += 1;
      });

      const older = outcomeOfGo(router, 'a');
      await started.wait();
      await reg.close();
      await release();

      expect(await older).toBe('TransitionAborted');
      expect(starts).toBe(0);
      expect(router.globals.current?.name).toBe('home');
    });
  });

  describe(`a started navigation the tracker has not yet seen start (${name})`, () => {
    const cases = (['WAIT', 'NOWAIT'] as const).flatMap((wait) =>
      (['go', 'stateService.go'] as const).map((by) => [wait, by] as const),
    );

    it.each(
      cases.flatMap(([wait, by]) =>
        (['above', 'level with'] as const).map(
          (priority) => [priority, wait, by] as const,
        ),
      ),
    )(
      'stays superseded, held in a plain onStart hook %s the tracker: %s, %s',
      async (priority, wait, by) => {
        const router = createRouter();
        const reg = openScope();
        const held = makeSignal();
        await router.stateService.go('home');

        // Registered before the tracker's, so ahead of it at its priority too.
        router.transitionService.onStart(
          { to: 'a' },
          (transition) => {
            // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
            (transition as ResolveTransition)
              .injector()
              .getAsync('feed')
              .catch(() => {});

            return held.wait();
          },
          {
            priority:
              priority === 'above' ? Number.MAX_VALUE : Number.MAX_SAFE_INTEGER,
          },
        );
        await reg.run(
          resolve(router, 'a', 'feed', () => Effect.never, {
            policy: { when: 'LAZY', async: wait },
          }),
        );

        const older =
          by === 'go'
            ? outcomeOfGo(router, 'a')
            : outcomeOfPlainGo(router, 'a');

        await tick();

        expect(router.globals.transition?.to().name).toBe('a');
        expect(await outcomeOfGo(router, 'b')).toBe('at b');

        await Effect.runPromise(held.trigger);

        expect(await older).toBe(
          by === 'go' ? 'TransitionSuperseded' : RejectType.SUPERSEDED,
        );

        await reg.close();
      },
    );

    it.each(cases)(
      'stays superseded, when hooks of three navigations let go in one tick: %s, %s',
      async (wait, by) => {
        const router = createRouter();
        const reg = openScope();
        let open = (): void => {};

        // One native promise, so its waiters let go in the order they began to wait.
        const session = new Promise<void>((settle) => {
          open = settle;
        });

        const landed: (string | undefined)[] = [];
        router.stateRegistry.register({ name: 'third' });
        await router.stateService.go('home');

        await reg.run(
          resolve(router, 'a', 'feed', () => Effect.never, {
            policy: { when: 'LAZY', async: wait },
          }),
        );
        router.transitionService.onBefore({ to: 'a' }, (transition) => {
          // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
          (transition as ResolveTransition)
            .injector()
            .getAsync('feed')
            .catch(() => {});

          return session;
        });
        router.transitionService.onBefore({ to: 'third' }, () => session);
        router.transitionService.onFinish({ to: 'b' }, () => session);
        router.transitionService.onSuccess({}, (transition) => {
          landed.push(transition.to().name);
        });

        const older =
          by === 'go'
            ? outcomeOfGo(router, 'a')
            : outcomeOfPlainGo(router, 'a');

        const third = outcomeOfPlainGo(router, 'third');
        const newer = outcomeOfPlainGo(router, 'b');
        await tick();
        open();

        expect(await newer).toBe('resolved');
        expect(await third).toBe('resolved');
        expect(landed).toEqual(['b', 'third']);
        expect(await older).toBe(
          by === 'go' ? 'TransitionSuperseded' : RejectType.SUPERSEDED,
        );

        await reg.close();
      },
    );
  });
}
