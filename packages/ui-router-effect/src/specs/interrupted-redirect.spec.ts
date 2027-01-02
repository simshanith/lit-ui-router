import { Effect, Fiber } from 'effect';
import { describe, expect, it } from 'vitest';

import { go } from '../index.js';
import {
  CPU_BOUND_TIMEOUT,
  asCore,
  deferred,
  described,
  harnesses,
  microtasks,
  report,
  reusable,
} from './go-harness.js';
import { tick } from './test-utils.js';

/** Past the microtasks a redirect takes to be created and land. */
const LAST_MICROTASK = 40;

describe.each(harnesses)('an interrupted go on $name', ({ create }) => {
  async function atHome() {
    const router = asCore(create());

    router.stateRegistry.register({
      name: 'home',
      params: { p: { value: 0, type: 'int' } },
    });

    for (const name of ['x', 'b', 'c']) router.stateRegistry.register({ name });

    await router.stateService.go('home');

    return router;
  }

  it.each(['onBefore', 'onStart', 'onEnter'] as const)(
    'lands nowhere once its fiber ended, whenever an %s hook redirects it',
    async (phase) => {
      const router = await atHome();
      const reset = reusable(router);
      const createHooks = router.transitionService.getHooks('onCreate').length;
      const wrong: string[] = [];

      for (let count = 0; count <= LAST_MICROTASK; count += 1) {
        const held = deferred();
        router.transitionService[phase]({ to: 'x' }, () =>
          held.promise.then(() => router.stateService.target('b')),
        );

        const fiber = Effect.runFork(described(go(router, 'x')));
        await tick();
        held.resolve();
        await microtasks(count);
        await Effect.runPromise(Fiber.interrupt(fiber));
        // Read once the fiber ended: effect 3 delivers the interrupt some microtasks later.
        const landed = router.globals.current.name === 'b';
        await tick();

        const end = router.globals.current.name;

        if (end !== (landed ? 'b' : 'home')) wrong.push(`${count}: ${end}`);

        expect(router.transitionService.getHooks('onCreate')).toHaveLength(
          createHooks,
        );
        await reset();
      }

      expect(wrong).toEqual([]);
    },
    CPU_BOUND_TIMEOUT,
  );

  it('restarts a follower when interrupted before the redirect exists', async () => {
    const router = await atHome();
    const held = deferred();
    let runs = 0;
    router.transitionService.onStart({ to: 'x' }, () => {
      runs += 1;

      return held.promise.then(() => router.stateService.target('b'));
    });

    const owner = Effect.runFork(go(router, 'x'));
    await tick();
    const follower = report(go(router, 'x'));
    await tick();
    held.resolve();
    await microtasks(5);
    await Effect.runPromise(Fiber.interrupt(owner));

    expect(await follower).toBe('success at b');
    expect(runs).toBe(2);
  });

  it('runs no hook of the redirect, and leaves the router to a newer navigation', async () => {
    const router = await atHome();
    const held = deferred();
    router.transitionService.onStart({ to: 'x' }, () =>
      held.promise.then(() => router.stateService.target('b')),
    );

    let redirects = 0;
    router.transitionService.onBefore({ to: 'b' }, () => {
      redirects += 1;
    });

    const fiber = Effect.runFork(go(router, 'x'));
    await tick();
    held.resolve();
    await microtasks(5);
    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(await report(go(router, 'c'))).toBe('success at c');
    await tick();
    expect(router.globals.current.name).toBe('c');
    expect(redirects).toBe(0);
  });
});
