import { describe, expect, it } from 'vitest';
import { Effect, Fiber, Stream, SubscriptionRef } from 'effect';
import { RejectType } from '@uirouter/core';

import { clearError, errorRef, pendingRef } from '../transition-refs.js';
import { hookRouters } from './hook-routers.js';
import { tick } from './test-utils.js';

const get = <T>(ref: SubscriptionRef.SubscriptionRef<T>) =>
  Effect.runSync(SubscriptionRef.get(ref));

// A function on Effect 4, a member of the ref on Effect 3.
const changesOf = <T>(
  ref: SubscriptionRef.SubscriptionRef<T>,
): Stream.Stream<T> =>
  'changes' in SubscriptionRef
    ? SubscriptionRef.changes(ref)
    : // SAFETY: only Effect 3 lacks the function, and there the ref carries the stream.
      (
        ref as SubscriptionRef.SubscriptionRef<T> & {
          readonly changes: Stream.Stream<T>;
        }
      ).changes;

describe.each(hookRouters)('clearError on %s', (_name, make) => {
  function failingOnA() {
    const router = make();
    router.transitionService.onEnter({ entering: 'a' }, () => {
      throw new Error('boom');
    });

    const visit = async (state: string) => {
      await router.stateService.go(state).catch(() => {});
      await tick();
    };

    return { router, error: errorRef(router), visit };
  }

  it('clears an error that going to the open state leaves in place', async () => {
    const { router, error, visit } = failingOnA();
    await visit('home');
    await visit('a');
    await visit('home');
    expect(get(error)?.type).toBe(RejectType.ERROR);

    Effect.runSync(clearError(router));
    expect(get(error)).toBeUndefined();
    expect(router.globals.current?.name).toBe('home');
  });

  it('lets a later failure set the ref again', async () => {
    const { router, error, visit } = failingOnA();
    await visit('a');
    Effect.runSync(clearError(router));
    await visit('a');

    expect(get(error)?.type).toBe(RejectType.ERROR);
  });

  it('leaves the transition in flight alone', async () => {
    const { router, error } = failingOnA();
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    router.transitionService.onEnter({ entering: 'b' }, () => held);
    const done = router.stateService.go('b');
    await tick();

    Effect.runSync(clearError(router));
    expect(get(pendingRef(router))?.to().name).toBe('b');

    release();
    await done;
    expect(get(error)).toBeUndefined();
    expect(router.globals.current?.name).toBe('b');
  });

  it('publishes one change, and none when there is no error', async () => {
    const { router, error, visit } = failingOnA();
    const seen: (string | undefined)[] = [];

    const fiber = Effect.runFork(
      Stream.runForEach(changesOf(error), (rejection) =>
        Effect.sync(() => seen.push(rejection && 'error')),
      ),
    );

    await tick();

    Effect.runSync(clearError(router));
    await visit('a');
    Effect.runSync(clearError(router));
    Effect.runSync(clearError(router));
    await visit('b');
    expect(seen).toEqual([undefined, 'error', undefined]);

    await Effect.runPromise(Fiber.interrupt(fiber));
  });

  it('does nothing until it is run', async () => {
    const { router, error, visit } = failingOnA();
    await visit('a');
    clearError(router);

    expect(get(error)?.type).toBe(RejectType.ERROR);
  });
});
