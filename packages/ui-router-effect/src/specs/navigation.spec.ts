import { describe, it, expect, vi } from 'vitest';
import { Cause, Effect, Exit, Fiber } from 'effect';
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

function isInterruptedOnly(exit: Exit.Exit<unknown, unknown>): boolean {
  if (!Exit.isFailure(exit)) return false;

  // SAFETY: Effect 4 exports `Cause.hasInterruptsOnly`; Effect 3 exports `Cause.isInterruptedOnly`.
  const causeMod = Cause as {
    readonly hasInterruptsOnly?: (cause: Cause.Cause<unknown>) => boolean;
    readonly isInterruptedOnly?: (cause: Cause.Cause<unknown>) => boolean;
  };

  const check = causeMod.hasInterruptsOnly ?? causeMod.isInterruptedOnly;

  if (!check) {
    throw new Error(
      'Neither Cause.hasInterruptsOnly nor Cause.isInterruptedOnly is available',
    );
  }

  return check(exit.cause);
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

  it('succeeds with the settled route snapshot and params and cleans up its onCreate hook', async () => {
    const router = createRouter();
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const snapshot = await Effect.runPromise(go(router, 'b', { id: '42' }));

    expect(snapshot.current?.name).toBe('b');
    expect(snapshot.params.id).toBe('42');
    expect(snapshot.transition?.to().name).toBe('b');
    expect(snapshot.includes('b', { id: '42' })).toBe(true);
    expect(snapshot.includes('a')).toBe(false);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('captures the settled snapshot even when a second navigation starts inside onSuccess', async () => {
    const router = createRouter();
    let secondPromise: Promise<unknown> | undefined;

    router.transitionService.onSuccess({ to: 'a' }, () => {
      secondPromise = router.stateService.go('b', { id: '7' });
    });

    const origGo = router.stateService.go.bind(router.stateService);

    const spy = vi
      .spyOn(router.stateService, 'go')
      .mockImplementation((to, params, options) => {
        const promise = origGo(to, params, options);

        if (to !== 'a') return promise;

        // Wait for the follow-up navigation to settle so live router state is `b` before `go`'s `.then` runs.
        const delayed = promise.then(async (state) => {
          await secondPromise;

          return state;
        });

        return Object.assign(delayed, { transition: promise.transition });
      });

    try {
      const first = await Effect.runPromise(go(router, 'a'));

      expect(router.globals.current.name).toBe('b');
      expect(router.globals.params.id).toBe('7');
      expect(first.current?.name).toBe('a');
      expect(first.params.id).toBeUndefined();
      expect(first.transition?.to().name).toBe('a');
      expect(first.includes('a')).toBe(true);
      expect(first.includes('b')).toBe(false);
    } finally {
      spy.mockRestore();
    }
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

    const hooksBefore = router.transitionService.getHooks('onCreate').length;
    const snapshot = await Effect.runPromise(go(router, 'a'));

    expect(snapshot.current?.name).toBe('b.child');
    expect(snapshot.params.id).toBe('9');
    expect(snapshot.transition?.to().name).toBe('b.child');
    expect(snapshot.transition?.redirectedFrom()?.to().name).toBe('b');
    expect(snapshot.includes('b', { id: '9' })).toBe(true);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('follows an onInvalid redirect and succeeds with the target snapshot', async () => {
    const router = createRouter();
    router.stateService.onInvalid(() => router.stateService.target('a'));
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const snapshot = await Effect.runPromise(go(router, 'missing'));

    expect(snapshot.current?.name).toBe('a');
    expect(snapshot.transition?.to().name).toBe('a');
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('succeeds with the current settled snapshot when ignored as same state and params', async () => {
    const router = createRouter();
    const initial = await Effect.runPromise(go(router, 'b', { id: '5' }));

    const repeated = await Effect.runPromise(go(router, 'b', { id: '5' }));

    expect(repeated.current?.name).toBe('b');
    expect(repeated.params.id).toBe('5');
    expect(repeated.transition).toBe(initial.transition);
  });

  it('succeeds immediately with the current snapshot for SameAsCurrent while another transition is pending', async () => {
    const router = createRouter();
    await routerGo(router, 'a');
    const releaseB = hold(router, 'b');

    const pendingPromise = router.stateService.go('b', { id: '1' });
    await tick();

    const current = await Effect.runPromise(go(router, 'a'));
    expect(current.current?.name).toBe('a');
    expect(pendingPromise.transition._aborted).toBe(true);

    releaseB();
    await pendingPromise.catch(() => undefined);
  });

  it('follows a same-as-pending transition and succeeds with its settled snapshot', async () => {
    const router = createRouter();
    await routerGo(router, 'a');
    const releaseB = hold(router, 'b');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '3' });
    await tick();

    let settled = false;

    const fiber = Effect.runFork(
      go(router, 'b', { id: '3' }).pipe(
        Effect.tap(() => Effect.sync(() => (settled = true))),
      ),
    );

    await tick();
    expect(settled).toBe(false);

    releaseB();
    const snapshot = await Effect.runPromise(Fiber.join(fiber));
    await pendingPromise;

    expect(snapshot.current?.name).toBe('b');
    expect(snapshot.params.id).toBe('3');
    expect(snapshot.transition).toBe(pendingPromise.transition);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('follows a same-as-pending transition through a redirect', async () => {
    const router = createRouter();
    await routerGo(router, 'a');
    let releaseStart!: () => void;
    const heldStart = new Promise<void>((resolve) => (releaseStart = resolve));
    router.transitionService.onStart({ to: 'b' }, () => heldStart);
    router.transitionService.onEnter({ to: 'b' }, (transition) =>
      transition.router.stateService.target('b.child', { id: '8' }),
    );
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '8' });
    await tick();

    const fiber = Effect.runFork(go(router, 'b', { id: '8' }));
    await tick();

    releaseStart();
    const snapshot = await Effect.runPromise(Fiber.join(fiber));
    await pendingPromise;

    expect(snapshot.current?.name).toBe('b.child');
    expect(snapshot.params.id).toBe('8');
    expect(snapshot.transition?.redirectedFrom()).toBe(
      pendingPromise.transition,
    );
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('fails with the matching tagged error when a followed same-as-pending transition fails', async () => {
    const router = createRouter();
    await routerGo(router, 'a');
    let rejectEnter!: (reason: Error) => void;

    const heldEnter = new Promise<void>((_resolve, reject) => {
      rejectEnter = reject;
    });

    router.transitionService.onEnter({ entering: 'b' }, () => heldEnter);
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '1' });
    await tick();

    const fiber = Effect.runFork(Effect.flip(go(router, 'b', { id: '1' })));
    await tick();

    rejectEnter(new Error('pending boom'));
    const error = await Effect.runPromise(Fiber.join(fiber));
    await pendingPromise.catch(() => undefined);

    expect(error).toBeInstanceOf(TransitionError);
    expect(error._tag).toBe('TransitionError');
    expect(error.rejection.type).toBe(RejectType.ERROR);
    expect(error.rejection.detail).toEqual(new Error('pending boom'));
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    const router2 = createRouter();
    await routerGo(router2, 'a');
    const hooksBefore2 = router2.transitionService.getHooks('onCreate').length;
    const releaseChild = hold(router2, 'b.child');
    const pendingChild = router2.stateService.go('b.child', { id: '1' });
    await tick();

    const supersededFiber = Effect.runFork(
      Effect.flip(go(router2, 'b.child', { id: '1' })),
    );

    await tick();

    const superseding = router2.stateService.go('b', { id: '2' });
    releaseChild();
    const supersededErr = await Effect.runPromise(Fiber.join(supersededFiber));
    await pendingChild.catch(() => undefined);
    await superseding;

    expect(supersededErr).toBeInstanceOf(TransitionSuperseded);
    expect(supersededErr._tag).toBe('TransitionSuperseded');
    expect(supersededErr.rejection.type).toBe(RejectType.SUPERSEDED);
    expect(router2.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore2,
    );
  });

  it('leaves a followed same-as-pending transition unaborted when the fiber is interrupted', async () => {
    const router = createRouter();
    await routerGo(router, 'a');
    const releaseB = hold(router, 'b');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '4' });
    await tick();

    const fiber = Effect.runFork(go(router, 'b', { id: '4' }));
    await tick();

    await Effect.runPromise(Fiber.interrupt(fiber));
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(isInterruptedOnly(exit)).toBe(true);
    expect(pendingPromise.transition._aborted).toBeFalsy();
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    releaseB();
    await pendingPromise;
    expect(router.globals.current.name).toBe('b');
    expect(router.globals.params.id).toBe('4');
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
    expect(error.rejection.detail).toBeInstanceOf(Transition);
    // SAFETY: asserted `instanceof Transition` on the line above.
    expect((error.rejection.detail as Transition).to().name).toBe('b');
    expect(error.message).toBe(error.rejection.toString());
  });

  it('fails with TransitionAborted when a hook returns false and cleans up its onCreate hook', async () => {
    const router = createRouter();
    const releaseB = hold(router, 'b');
    router.transitionService.onBefore({ to: 'a' }, () => false);
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const abortedExit = await Effect.runPromiseExit(go(router, 'a'));
    expect(Exit.isFailure(abortedExit)).toBe(true);
    expect(isInterruptedOnly(abortedExit)).toBe(false);

    const pendingB = router.stateService.go('b', { id: '1' });
    await tick();

    const error = await Effect.runPromise(Effect.flip(go(router, 'a')));

    releaseB();
    await pendingB;

    expect(error).toBeInstanceOf(TransitionAborted);
    expect(error).toBeInstanceOf(Error);
    expect(error._tag).toBe('TransitionAborted');
    expect(error.rejection).toBeInstanceOf(Rejection);
    expect(error.rejection.type).toBe(RejectType.ABORTED);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('fails with TransitionInvalid for an unregistered target and leaves onCreate hooks unchanged', async () => {
    const router = createRouter();
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const missing = await Effect.runPromise(Effect.flip(go(router, 'nope')));

    expect(missing).toBeInstanceOf(TransitionInvalid);
    expect(missing._tag).toBe('TransitionInvalid');
    expect(missing.rejection.type).toBe(RejectType.INVALID);
    expect(String(missing.rejection.detail)).toContain('nope');
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    router.stateService.onInvalid(() => router.stateService.target('alsoNope'));

    const invalidRedirect = await Effect.runPromise(
      Effect.flip(go(router, 'stillNope')),
    );

    expect(invalidRedirect).toBeInstanceOf(TransitionInvalid);
    expect(invalidRedirect._tag).toBe('TransitionInvalid');
    expect(invalidRedirect.rejection.type).toBe(RejectType.INVALID);
    expect(String(invalidRedirect.rejection.detail)).toContain('alsoNope');
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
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
    expect(resolveErr.rejection.detail).toEqual(new Error('resolve boom'));

    router.transitionService.onEnter({ entering: 'a' }, () => {
      throw new Error('hook boom');
    });

    const hookErr = await Effect.runPromise(Effect.flip(go(router, 'a')));

    expect(hookErr).toBeInstanceOf(TransitionError);
    expect(hookErr._tag).toBe('TransitionError');
    expect(hookErr.rejection.type).toBe(RejectType.ERROR);
    expect(hookErr.rejection.detail).toEqual(new Error('hook boom'));

    // Core's invalidTransition onBefore hook throws an Error for abstract targets.
    const abstractErr = await Effect.runPromise(
      Effect.flip(go(router, 'abstractParent')),
    );

    expect(abstractErr).toBeInstanceOf(TransitionError);
    expect(abstractErr._tag).toBe('TransitionError');
    expect(abstractErr.rejection.type).toBe(RejectType.ERROR);
  });

  it('fails with TransitionError on too many consecutive redirects', async () => {
    const router = createRouter();
    router.transitionService.onBefore({ to: 'a' }, (transition) =>
      transition.router.stateService.target('b', { id: '1' }),
    );
    router.transitionService.onBefore({ to: 'b' }, (transition) =>
      transition.router.stateService.target('a'),
    );
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const error = await Effect.runPromise(Effect.flip(go(router, 'a')));

    expect(error).toBeInstanceOf(TransitionError);
    expect(error._tag).toBe('TransitionError');
    expect(error.rejection.type).toBe(RejectType.ERROR);
    expect(String(error.rejection.detail)).toContain(
      'Too many consecutive Transition redirects',
    );
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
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
    expect(asyncErr.rejection.detail).toBe(boom);

    const syncErr = await Effect.runPromise(
      Effect.flip(go(router, 'a', undefined, { reload: 'no-such-state' })),
    );

    expect(syncErr).toBeInstanceOf(TransitionError);
    expect(syncErr._tag).toBe('TransitionError');
    expect(syncErr.rejection.type).toBe(RejectType.ERROR);
    expect(syncErr.rejection.detail).toBeInstanceOf(Error);
  });

  it('falls back to rejection.message when detail.toString throws', async () => {
    const router = createRouter();

    const badDetail = Object.assign(new Error('opaque'), {
      toString() {
        throw new Error('toString exploded');
      },
    });

    router.stateService.onInvalid(() => Promise.reject(badDetail));

    const error = await Effect.runPromise(
      Effect.flip(go(router, 'unregistered')),
    );

    expect(error).toBeInstanceOf(TransitionError);
    expect(error._tag).toBe('TransitionError');
    expect(error.rejection.detail).toBe(badDetail);
    expect(error.message).toBe(error.rejection.message);
  });

  it('supports instanceof, Effect.catchTag, and yield* on tagged error classes', async () => {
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

    const yielded = await Effect.runPromise(
      Effect.gen(function* () {
        return yield* new TransitionAborted({
          rejection: Rejection.aborted('manual'),
        });
      }).pipe(
        Effect.catchTag('TransitionAborted', (err) => {
          expect(err).toBeInstanceOf(TransitionAborted);
          expect(err).toBeInstanceOf(Error);

          return Effect.succeed(`yielded:${String(err.rejection.detail)}`);
        }),
      ),
    );

    expect(yielded).toBe('yielded:manual');
  });

  it('aborts the in-flight transition when the fiber is interrupted', async () => {
    const router = createRouter();
    await routerGo(router, 'a');
    const releaseB = hold(router, 'b');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    let started: Transition | undefined;
    router.transitionService.onStart({ to: 'b' }, (transition) => {
      started = transition;
    });

    const fiber = Effect.runFork(go(router, 'b', { id: '1' }));
    await tick();
    expect(started?.to().name).toBe('b');

    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(started?._aborted).toBe(true);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    releaseB();
    await tick();

    expect(router.globals.current.name).toBe('a');
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(isInterruptedOnly(exit)).toBe(true);
  });

  it('aborts a redirected transition when the fiber is interrupted', async () => {
    const router = createRouter();
    await routerGo(router, 'a');
    const releaseChild = hold(router, 'b.child');
    router.transitionService.onBefore({ to: 'b' }, (transition) =>
      transition.router.stateService.target('b.child', { id: '1' }),
    );
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    let redirected: Transition | undefined;
    router.transitionService.onStart({ to: 'b.child' }, (transition) => {
      redirected = transition;
    });

    const fiber = Effect.runFork(go(router, 'b', { id: '1' }));
    await tick();
    expect(redirected?.to().name).toBe('b.child');

    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(redirected?._aborted).toBe(true);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    releaseChild();
    await tick();
    expect(router.globals.current.name).toBe('a');
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(isInterruptedOnly(exit)).toBe(true);
  });

  it('interrupts the fiber without aborting an onInvalid redirect', async () => {
    const router = createRouter();
    await routerGo(router, 'a');
    const releaseB = hold(router, 'b');
    router.stateService.onInvalid(() =>
      router.stateService.target('b', { id: '1' }),
    );
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    let redirected: Transition | undefined;
    router.transitionService.onStart({ to: 'b' }, (transition) => {
      redirected = transition;
    });

    const fiber = Effect.runFork(go(router, 'missing'));
    await tick();
    expect(redirected?.to().name).toBe('b');

    await Effect.runPromise(Fiber.interrupt(fiber));
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(isInterruptedOnly(exit)).toBe(true);
    expect(redirected?._aborted).toBeFalsy();
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    releaseB();
    await tick();
    expect(router.globals.current.name).toBe('b');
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
