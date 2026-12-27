import { describe, expect, it } from 'vitest';
import * as RejectType from '@repo/transition-status/transition-reject-type';
import { Effect } from 'effect';

import { resolve, type ResolveTransition } from '../index.js';
import {
  makeSignal,
  openScope,
  outcomeOfGo,
  outcomeOfPlainGo,
  resolveRouters,
} from './hook-routers.js';
import { tick } from './test-utils.js';

for (const [name, createRouter] of resolveRouters) {
  describe(`a navigation reading an Effect resolve whose Scope closes (${name})`, () => {
    it('is aborted before it starts when the Scope closes on a resolve a plain onBefore hook swallows', async () => {
      const router = createRouter();
      const reg = openScope();
      const started = makeSignal();
      const held = makeSignal();
      await router.stateService.go('home');

      await reg.run(
        resolve(router, 'a', 'feed', () =>
          Effect.flatMap(started.trigger, () => Effect.never),
        ),
      );
      router.transitionService.onBefore({ to: 'a' }, (transition) => {
        // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
        (transition as ResolveTransition)
          .injector()
          .getAsync('feed')
          .catch(() => {});

        return held.wait();
      });

      let starts = 0;

      router.transitionService.onStart({ to: 'a' }, () => {
        starts += 1;
      });

      const older = outcomeOfGo(router, 'a');
      await started.wait();
      await reg.close();
      await Effect.runPromise(held.trigger);

      expect(await older).toBe('TransitionAborted');
      expect(starts).toBe(0);
      expect(router.globals.current?.name).toBe('home');
    });
  });

  describe(`a navigation reading a WAIT Effect resolve that interrupts itself (${name})`, () => {
    it('is aborted before it starts, although a plain onBefore hook swallows the read', async () => {
      const router = createRouter();
      const reg = openScope();
      let starts = 0;
      await router.stateService.go('home');

      await reg.run(resolve(router, 'a', 'feed', () => Effect.interrupt));
      router.transitionService.onBefore({ to: 'a' }, async (transition) => {
        // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
        const injector = (transition as ResolveTransition).injector();
        await injector.getAsync('feed').catch(() => {});
      });
      router.transitionService.onStart({ to: 'a' }, () => {
        starts += 1;
      });

      expect(await outcomeOfGo(router, 'a')).toBe('TransitionAborted');
      expect(starts).toBe(0);
      expect(router.globals.current?.name).toBe('home');

      await reg.close();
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
