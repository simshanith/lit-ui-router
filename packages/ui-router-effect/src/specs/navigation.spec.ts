import { describe, it, expect, vi } from 'vitest';
import { Effect, Exit, Fiber } from 'effect';
import {
  Rejection,
  RejectType,
  type StateDeclaration,
  Transition,
} from '@uirouter/core';

import {
  go,
  TransitionAborted,
  TransitionError,
  TransitionIgnored,
  TransitionInvalid,
  TransitionSuperseded,
} from '../navigation.js';
import {
  createTestRouter,
  hold,
  routerGo,
  testStates,
  tick,
} from './test-utils.js';

const failingState: StateDeclaration = {
  name: 'fails',
  url: '/fails',
  resolve: [
    {
      token: 'data',
      resolveFn: () => Promise.reject(new Error('resolve boom')),
    },
  ],
};

const abstractState: StateDeclaration = {
  name: 'abstractParent',
  abstract: true,
};

function createRouter(extra: StateDeclaration[] = []) {
  const router = createTestRouter([...testStates, ...extra]);
  router.stateService.defaultErrorHandler(() => {});

  return router;
}

describe('go', () => {
  it('is lazy and starts one navigation per run', async () => {
    const router = createRouter();
    let starts = 0;
    router.transitionService.onStart({}, () => {
      starts += 1;
    });

    const effect = go(router, 'a');
    await tick();
    expect(starts).toBe(0);
    expect(router.globals.current.name).toBe('');

    const first = await Effect.runPromise(effect);
    expect(starts).toBe(1);
    expect(first.current?.name).toBe('a');

    await routerGo(router, 'b', { id: '1' });
    const second = await Effect.runPromise(effect);
    expect(starts).toBe(3);
    expect(second.current?.name).toBe('a');
    expect(second.transition).not.toBe(first.transition);
  });

  it('succeeds with the settled route snapshot and params', async () => {
    const router = createRouter();

    const snapshot = await Effect.runPromise(go(router, 'b', { id: '42' }));

    expect(snapshot.current?.name).toBe('b');
    expect(snapshot.params.id).toBe('42');
    expect(snapshot.transition?.to().name).toBe('b');
    expect(snapshot.includes('b', { id: '42' })).toBe(true);
    expect(snapshot.includes('a')).toBe(false);
  });

  it('captures the settled snapshot even if a later transition follows', async () => {
    const router = createRouter();

    const first = await Effect.runPromise(go(router, 'a'));
    const second = await Effect.runPromise(go(router, 'b', { id: '7' }));

    expect(first.current?.name).toBe('a');
    expect(first.params.id).toBeUndefined();
    expect(second.current?.name).toBe('b');
    expect(second.params.id).toBe('7');
  });

  it('follows redirects and succeeds with the redirected transition snapshot', async () => {
    const router = createRouter();
    router.transitionService.onBefore({ to: 'a' }, (transition) =>
      transition.router.stateService.target('b', { id: '9' }),
    );
    router.transitionService.onBefore({ to: 'b' }, (transition) =>
      transition.params().id === '9'
        ? transition.router.stateService.target('b.child', { id: '9' })
        : undefined,
    );

    const snapshot = await Effect.runPromise(go(router, 'a'));

    expect(snapshot.current?.name).toBe('b.child');
    expect(snapshot.params.id).toBe('9');
    expect(snapshot.transition?.to().name).toBe('b.child');
    expect(snapshot.transition?.redirectedFrom()?.to().name).toBe('b');
    expect(snapshot.includes('b', { id: '9' })).toBe(true);
  });

  it('follows an onInvalid redirect and succeeds with the target snapshot', async () => {
    const router = createRouter();
    router.stateService.onInvalid(() => router.stateService.target('a'));

    const snapshot = await Effect.runPromise(go(router, 'missing'));

    expect(snapshot.current?.name).toBe('a');
    expect(snapshot.transition?.to().name).toBe('a');
  });

  it('succeeds with the current settled snapshot when ignored as same state and params', async () => {
    const router = createRouter();
    const initial = await Effect.runPromise(go(router, 'b', { id: '5' }));

    const repeated = await Effect.runPromise(go(router, 'b', { id: '5' }));

    expect(repeated.current?.name).toBe('b');
    expect(repeated.params.id).toBe('5');
    expect(repeated.transition).toBe(initial.transition);
  });

  it('fails with TransitionSuperseded when superseded by a later navigation', async () => {
    const router = createRouter();
    const releaseA = hold(router, 'a');

    const firstFiber = Effect.runFork(Effect.flip(go(router, 'a')));
    await tick();

    const secondPromise = router.stateService.go('b', { id: '1' });
    releaseA();

    const error = await Effect.runPromise(Fiber.join(firstFiber));
    await secondPromise;

    expect(error).toBeInstanceOf(TransitionSuperseded);
    expect(error).toBeInstanceOf(Error);
    expect(error._tag).toBe('TransitionSuperseded');
    expect(error.rejection).toBeInstanceOf(Rejection);
    expect(error.rejection.type).toBe(RejectType.SUPERSEDED);
    expect(error.detail).toBeInstanceOf(Transition);
    // SAFETY: asserted `instanceof Transition` on the line above.
    expect((error.detail as Transition).to().name).toBe('b');
    expect(error.message).toBe(error.rejection.toString());
  });

  it('fails with TransitionAborted when a hook returns false', async () => {
    const router = createRouter();
    router.transitionService.onBefore({ to: 'a' }, () => false);

    const error = await Effect.runPromise(Effect.flip(go(router, 'a')));

    expect(error).toBeInstanceOf(TransitionAborted);
    expect(error).toBeInstanceOf(Error);
    expect(error._tag).toBe('TransitionAborted');
    expect(error.rejection).toBeInstanceOf(Rejection);
    expect(error.rejection.type).toBe(RejectType.ABORTED);
    expect(error.detail).toBe(error.rejection.detail);
  });

  it('fails with TransitionInvalid for an unregistered target', async () => {
    const router = createRouter();

    const missing = await Effect.runPromise(Effect.flip(go(router, 'nope')));

    expect(missing).toBeInstanceOf(TransitionInvalid);
    expect(missing._tag).toBe('TransitionInvalid');
    expect(missing.rejection.type).toBe(RejectType.INVALID);
    expect(String(missing.detail)).toContain('nope');

    router.stateService.onInvalid(() => router.stateService.target('alsoNope'));

    const invalidRedirect = await Effect.runPromise(
      Effect.flip(go(router, 'stillNope')),
    );

    expect(invalidRedirect).toBeInstanceOf(TransitionInvalid);
    expect(invalidRedirect._tag).toBe('TransitionInvalid');
    expect(invalidRedirect.rejection.type).toBe(RejectType.INVALID);
    expect(String(invalidRedirect.detail)).toContain('alsoNope');
  });

  it('fails with TransitionIgnored when supercede is false during an active transition', async () => {
    const router = createRouter();
    const releaseA = hold(router, 'a');

    const first = router.stateService.go('a');
    await tick();

    const error = await Effect.runPromise(
      Effect.flip(go(router, 'b', { id: '1' }, { supercede: false })),
    );

    releaseA();
    await first;

    expect(error).toBeInstanceOf(TransitionIgnored);
    expect(error._tag).toBe('TransitionIgnored');
    expect(error.rejection.type).toBe(RejectType.IGNORED);
  });

  it('fails with TransitionError when a resolve, hook, or abstract transition errors', async () => {
    const router = createRouter([failingState, abstractState]);

    const resolveErr = await Effect.runPromise(
      Effect.flip(go(router, 'fails')),
    );

    expect(resolveErr).toBeInstanceOf(TransitionError);
    expect(resolveErr._tag).toBe('TransitionError');
    expect(resolveErr.rejection.type).toBe(RejectType.ERROR);
    expect(resolveErr.detail).toEqual(new Error('resolve boom'));

    router.transitionService.onEnter({ entering: 'a' }, () => {
      throw new Error('hook boom');
    });

    const hookErr = await Effect.runPromise(Effect.flip(go(router, 'a')));

    expect(hookErr).toBeInstanceOf(TransitionError);
    expect(hookErr._tag).toBe('TransitionError');
    expect(hookErr.rejection.type).toBe(RejectType.ERROR);
    expect(hookErr.detail).toEqual(new Error('hook boom'));

    // Core's invalidTransition onBefore hook throws an Error for abstract targets.
    const abstractErr = await Effect.runPromise(
      Effect.flip(go(router, 'abstractParent')),
    );

    expect(abstractErr).toBeInstanceOf(TransitionError);
    expect(abstractErr._tag).toBe('TransitionError');
    expect(abstractErr.rejection.type).toBe(RejectType.ERROR);
  });

  it('normalizes non-Rejection throws and rejections into TransitionError', async () => {
    const router = createRouter();
    const boom = new Error('loader failed');
    router.stateService.onInvalid(() => Promise.reject(boom));

    const asyncErr = await Effect.runPromise(
      Effect.flip(go(router, 'unregistered')),
    );

    expect(asyncErr).toBeInstanceOf(TransitionError);
    expect(asyncErr._tag).toBe('TransitionError');
    expect(asyncErr.rejection).toBeInstanceOf(Rejection);
    expect(asyncErr.rejection.type).toBe(RejectType.ERROR);
    expect(asyncErr.detail).toBe(boom);

    const syncErr = await Effect.runPromise(
      Effect.flip(go(router, 'a', undefined, { reload: 'no-such-state' })),
    );

    expect(syncErr).toBeInstanceOf(TransitionError);
    expect(syncErr._tag).toBe('TransitionError');
    expect(syncErr.rejection.type).toBe(RejectType.ERROR);
    expect(syncErr.detail).toBeInstanceOf(Error);
  });

  it('supports narrowing failures with Effect.catchTag', async () => {
    const router = createRouter();
    router.transitionService.onBefore({ to: 'a' }, () => false);

    const outcome = await Effect.runPromise(
      go(router, 'a').pipe(
        Effect.map((snapshot) => `went:${snapshot.current?.name}`),
        Effect.catchTag('TransitionAborted', (err) =>
          Effect.succeed(`aborted:${err.rejection.type}`),
        ),
      ),
    );

    expect(outcome).toBe(`aborted:${RejectType.ABORTED}`);
  });

  it('aborts the in-flight transition when the fiber is interrupted', async () => {
    const router = createRouter();
    await routerGo(router, 'a');
    const releaseB = hold(router, 'b');

    let started: Transition | undefined;
    router.transitionService.onStart({ to: 'b' }, (transition) => {
      started = transition;
    });

    const fiber = Effect.runFork(go(router, 'b', { id: '1' }));
    await tick();
    expect(started?.to().name).toBe('b');

    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(started?._aborted).toBe(true);

    releaseB();
    await tick();

    expect(router.globals.current.name).toBe('a');
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it('aborts a redirected transition when the fiber is interrupted', async () => {
    const router = createRouter();
    await routerGo(router, 'a');
    const releaseChild = hold(router, 'b.child');
    router.transitionService.onBefore({ to: 'b' }, (transition) =>
      transition.router.stateService.target('b.child', { id: '1' }),
    );

    let redirected: Transition | undefined;
    router.transitionService.onStart({ to: 'b.child' }, (transition) => {
      redirected = transition;
    });

    const fiber = Effect.runFork(go(router, 'b', { id: '1' }));
    await tick();
    expect(redirected?.to().name).toBe('b.child');

    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(redirected?._aborted).toBe(true);

    releaseChild();
    await tick();
    expect(router.globals.current.name).toBe('a');
  });

  it('is a no-op to interrupt a fiber after the navigation settled', async () => {
    const router = createRouter();

    const fiber = Effect.runFork(go(router, 'a'));
    const settled = await Effect.runPromise(Fiber.join(fiber));
    expect(settled.current?.name).toBe('a');

    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(router.globals.current.name).toBe('a');
    expect(settled.transition?._aborted).toBeFalsy();
  });

  it('does not abort a superseding transition when the earlier fiber is interrupted', async () => {
    const router = createRouter();
    const releaseA = hold(router, 'a');
    const releaseB = hold(router, 'b');

    const firstFiber = Effect.runFork(go(router, 'a'));
    await tick();

    const secondFiber = Effect.runFork(go(router, 'b', { id: '2' }));
    await tick();

    await Effect.runPromise(Fiber.interrupt(firstFiber));
    releaseA();
    releaseB();

    const second = await Effect.runPromise(Fiber.join(secondFiber));
    expect(second.current?.name).toBe('b');
    expect(second.params.id).toBe('2');
    expect(router.globals.current.name).toBe('b');
  });

  it('leaves defaultErrorHandler untouched and produces no unhandled rejections', async () => {
    const unhandled: unknown[] = [];

    const onUnhandled = (cause: unknown): void => {
      unhandled.push(cause);
    };

    process.on('unhandledRejection', onUnhandled);

    try {
      const router = createTestRouter([...testStates, failingState]);
      const handler = vi.fn();
      router.stateService.defaultErrorHandler(handler);

      await Effect.runPromise(Effect.flip(go(router, 'fails')));
      expect(router.stateService.defaultErrorHandler()).toBe(handler);
      expect(handler).toHaveBeenCalledTimes(1);

      const releaseA = hold(router, 'a');
      const fiber = Effect.runFork(go(router, 'a'));
      await tick();
      await Effect.runPromise(Fiber.interrupt(fiber));
      releaseA();
      await tick();
      await tick();

      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});
