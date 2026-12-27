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
      'ends superseded, or aborted when a plain onBefore hook swallowed the cancellation: read by %s, %i resolve(s), %s, swallowing %s',
      async (...reading) => {
        const [reader, , , isSwallowing] = reading;
        const isStopped = reader === 'onBefore' && isSwallowing;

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

          const tag = isStopped ? 'TransitionAborted' : 'TransitionSuperseded';
          const type = isStopped ? RejectType.ABORTED : RejectType.SUPERSEDED;

          expect(await older).toBe(by === 'go' ? tag : type);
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
}
