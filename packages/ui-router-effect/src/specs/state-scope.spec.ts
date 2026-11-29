import { describe, it, expect } from 'vitest';
import {
  Context,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  ManagedRuntime,
  Scope,
} from 'effect';
import { RejectType, type StateDeclaration } from '@uirouter/core';

import { stateScope } from '../state-scope.js';
import {
  createTestRouter,
  hold,
  routerGo,
  testStates,
  tick,
} from './test-utils.js';

const extraStates: StateDeclaration[] = [
  ...testStates,
  { name: 'b.other', url: '/other' },
  {
    name: 'fails',
    url: '/fails',
    resolve: [
      { token: 'data', resolveFn: () => Promise.reject(new Error('boom')) },
    ],
  },
];

function createRouter() {
  const router = createTestRouter(extraStates);
  router.stateService.defaultErrorHandler(() => {});

  return router;
}

interface Greeter {
  readonly greet: (name: string) => string;
}

type DualContext = typeof Context & {
  GenericTag?: <S>(key: string) => Context.Service<S, S>;
};

// Effect 4 uses Context.Service; Effect 3 uses Context.GenericTag.
function makeServiceTag<T>(id: string): Context.Service<T, T> {
  const compat: DualContext = Context;

  if (compat.GenericTag) {
    return compat.GenericTag<T>(id);
  }

  return Context.Service<T>(id);
}

describe('stateScope', () => {
  it('opens on enter, runs finalizers with a success Exit on exit, and re-opens on re-enter', async () => {
    const router = createRouter();
    const events: string[] = [];
    const exits: Exit.Exit<unknown, unknown>[] = [];

    const stop = stateScope(
      router,
      'a',
      Effect.gen(function* () {
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            events.push('acquire');

            return 'resource';
          }),
          (_res, exit) =>
            Effect.sync(() => {
              exits.push(exit);
              events.push('release');
            }),
        );
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('finalizer');
          }),
        );
      }),
    );

    expect(events).toEqual([]);

    await routerGo(router, 'a');
    expect(events).toEqual(['acquire']);

    await routerGo(router, 'b', { id: '1' });
    expect(events).toEqual(['acquire', 'finalizer', 'release']);
    expect(exits).toHaveLength(1);
    expect(Exit.isSuccess(exits[0])).toBe(true);

    await routerGo(router, 'a');
    expect(events).toEqual(['acquire', 'finalizer', 'release', 'acquire']);

    stop();
    await tick();
    expect(events).toEqual([
      'acquire',
      'finalizer',
      'release',
      'acquire',
      'finalizer',
      'release',
    ]);
  });

  it('keeps a parent scope open across child transitions and closes when the parent exits', async () => {
    const router = createRouter();
    const events: string[] = [];

    const stop = stateScope(
      router,
      'b',
      Effect.gen(function* () {
        events.push('open:b');
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('close:b');
          }),
        );
      }),
    );

    await routerGo(router, 'b.child', { id: '1' });
    expect(events).toEqual(['open:b']);

    await routerGo(router, 'b.other', { id: '1' });
    expect(events).toEqual(['open:b']);

    await routerGo(router, 'b.child', { id: '1' });
    expect(events).toEqual(['open:b']);

    await routerGo(router, 'a');
    expect(events).toEqual(['open:b', 'close:b']);

    stop();
  });

  it('closes the old scope before opening the new one on param-change re-entry', async () => {
    const router = createRouter();
    const events: string[] = [];
    let releaseClose!: () => void;

    const stop = stateScope(
      router,
      'b',
      Effect.gen(function* () {
        const id = String(router.globals.params.id);
        events.push(`open:${id}`);
        yield* Effect.addFinalizer(() =>
          Effect.gen(function* () {
            events.push(`close-start:${id}`);

            if (id === '1') {
              yield* Effect.promise(
                () =>
                  new Promise<void>((resolve) => {
                    releaseClose = resolve;
                  }),
              );
            }

            events.push(`close-end:${id}`);
          }),
        );
      }),
    );

    await routerGo(router, 'b', { id: '1' });
    expect(events).toEqual(['open:1']);

    await routerGo(router, 'b', { id: '2' });
    // Old scope has started closing; new scope waits until old finalizers finish.
    expect(events).toEqual(['open:1', 'close-start:1']);

    releaseClose();
    await tick();
    expect(events).toEqual([
      'open:1',
      'close-start:1',
      'close-end:1',
      'open:2',
    ]);

    stop();
    await tick();
    expect(events).toEqual([
      'open:1',
      'close-start:1',
      'close-end:1',
      'open:2',
      'close-start:2',
      'close-end:2',
    ]);
  });

  it('opens immediately when the state (or a descendant) is already active at registration', async () => {
    const router = createRouter();
    await routerGo(router, 'b.child', { id: '1' });

    const events: string[] = [];

    const stopParent = stateScope(
      router,
      'b',
      Effect.gen(function* () {
        events.push('open:b');
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('close:b');
          }),
        );
      }),
    );

    const stopChild = stateScope(
      router,
      'b.child',
      Effect.gen(function* () {
        events.push('open:b.child');
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('close:b.child');
          }),
        );
      }),
    );

    await tick();
    expect(events).toEqual(['open:b', 'open:b.child']);

    stopChild();
    stopParent();
    await tick();
    expect(events).toEqual([
      'open:b',
      'open:b.child',
      'close:b.child',
      'close:b',
    ]);
  });

  it('matches exact state names, not globs', async () => {
    const router = createRouter();
    const events: string[] = [];

    const stop = stateScope(
      router,
      'b.**',
      Effect.sync(() => {
        events.push('opened');
      }),
    );

    await routerGo(router, 'b.child', { id: '1' });
    expect(events).toEqual([]);

    stop();
  });

  it('opens and closes nothing on aborted, superseded, redirected, ignored or failed transitions', async () => {
    const router = createRouter();
    const events: string[] = [];

    router.transitionService.onBefore({ to: 'b.other' }, () => false);
    router.transitionService.onEnter({ entering: 'b' }, (transition) =>
      transition.params().id === 'redirect'
        ? transition.router.stateService.target('a')
        : undefined,
    );

    const stopA = stateScope(
      router,
      'a',
      Effect.gen(function* () {
        events.push('open:a');
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('close:a');
          }),
        );
      }),
    );

    const stopB = stateScope(
      router,
      'b',
      Effect.gen(function* () {
        events.push('open:b');
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('close:b');
          }),
        );
      }),
    );

    const stopOther = stateScope(
      router,
      'b.other',
      Effect.gen(function* () {
        events.push('open:b.other');
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('close:b.other');
          }),
        );
      }),
    );

    const stopFails = stateScope(
      router,
      'fails',
      Effect.gen(function* () {
        events.push('open:fails');
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('close:fails');
          }),
        );
      }),
    );

    await routerGo(router, 'a');
    expect(events).toEqual(['open:a']);

    // Aborted via onBefore returning false
    await expect(
      router.stateService.go('b.other', { id: '1' }),
    ).rejects.toMatchObject({ type: RejectType.ABORTED });
    await tick();
    expect(events).toEqual(['open:a']);

    // Failed via rejecting resolve
    await expect(router.stateService.go('fails')).rejects.toMatchObject({
      type: RejectType.ERROR,
    });
    await tick();
    expect(events).toEqual(['open:a']);

    // Redirected away from 'b' back to 'a'
    await router.stateService
      .go('b', { id: 'redirect' })
      .catch(() => undefined);
    await tick();
    expect(events).toEqual(['open:a']);

    // Ignored (already on 'a')
    await router.stateService.go('a').catch(() => undefined);
    await tick();
    expect(events).toEqual(['open:a']);

    // Superseded: start entering 'b' while held, then supersede by navigating to 'c'
    router.stateRegistry.register({ name: 'c', url: '/c' });
    const releaseB = hold(router, 'b');
    const first = router.stateService.go('b', { id: '1' });
    await tick();
    const second = router.stateService.go('c');
    releaseB();
    await expect(first).rejects.toMatchObject({ type: RejectType.SUPERSEDED });
    await second;
    await tick();
    expect(events).toEqual(['open:a', 'close:a']);

    stopA();
    stopB();
    stopOther();
    stopFails();
  });

  it('interrupts both the running body fiber and forkScoped fibers on exit', async () => {
    const router = createRouter();
    const events: string[] = [];

    const stop = stateScope(
      router,
      'a',
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('scope-finalizer');
          }),
        );
        yield* Effect.forkScoped(
          Effect.never.pipe(
            Effect.onInterrupt(() =>
              Effect.sync(() => {
                events.push('forked-interrupted');
              }),
            ),
          ),
        );
        yield* Effect.never.pipe(
          Effect.onInterrupt(() =>
            Effect.sync(() => {
              events.push('body-interrupted');
            }),
          ),
        );
      }),
    );

    await routerGo(router, 'a');
    expect(events).toEqual([]);

    await routerGo(router, 'b', { id: '1' });
    // Body stops before scope closes; scope finalizers run LIFO (forkScoped before addFinalizer).
    expect(events).toEqual([
      'body-interrupted',
      'forked-interrupted',
      'scope-finalizer',
    ]);

    stop();
  });

  it('deregister removes the hook, closes an open scope, and is idempotent', async () => {
    const router = createRouter();
    const events: string[] = [];

    const stopWhileInactive = stateScope(
      router,
      'a',
      Effect.sync(() => {
        events.push('never');
      }),
    );

    stopWhileInactive();
    stopWhileInactive();

    const stop = stateScope(
      router,
      'a',
      Effect.gen(function* () {
        events.push('open');
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('close');
          }),
        );
      }),
    );

    await routerGo(router, 'a');
    expect(events).toEqual(['open']);

    stop();
    stop();
    await tick();
    expect(events).toEqual(['open', 'close']);

    await routerGo(router, 'b', { id: '1' });
    await routerGo(router, 'a');
    expect(events).toEqual(['open', 'close']);
  });

  it('skips opening a queued re-entry if the state exits before the prior close finishes', async () => {
    const router = createRouter();
    const events: string[] = [];
    let releaseClose!: () => void;

    const stop = stateScope(
      router,
      'b',
      Effect.gen(function* () {
        const id = String(router.globals.params.id);
        events.push(`open:${id}`);
        yield* Effect.addFinalizer(() =>
          Effect.gen(function* () {
            events.push(`close-start:${id}`);

            if (id === '1') {
              yield* Effect.promise(
                () =>
                  new Promise<void>((resolve) => {
                    releaseClose = resolve;
                  }),
              );
            }

            events.push(`close-end:${id}`);
          }),
        );
      }),
    );

    await routerGo(router, 'b', { id: '1' });
    await routerGo(router, 'b', { id: '2' });
    // Leave 'b' while id=1 is still closing; id=2 must never open.
    await routerGo(router, 'a');

    releaseClose();
    await tick();
    expect(events).toEqual(['open:1', 'close-start:1', 'close-end:1']);

    stop();
  });

  it('propagates failures and defects to the runner without breaking the router and still closes the scope on exit', async () => {
    const router = createRouter();
    const events: string[] = [];
    const fibers: Fiber.Fiber<unknown, unknown>[] = [];

    const stopFail = stateScope(
      router,
      'a',
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('fail-finalizer');
          }),
        );

        return yield* Effect.fail('boom-error');
      }),
      {
        runFork: (eff) => {
          fibers.push(Effect.runFork(eff));
        },
      },
    );

    const stopDefect = stateScope(
      router,
      'b',
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('defect-finalizer');
          }),
        );

        return yield* Effect.die(new Error('boom-defect'));
      }),
      {
        runFork: (eff) => {
          fibers.push(Effect.runFork(eff));
        },
      },
    );

    await routerGo(router, 'a');
    const failExit = await Effect.runPromise(Fiber.await(fibers[0]));
    expect(Exit.isFailure(failExit)).toBe(true);
    expect(events).toEqual([]);

    // Router still navigates cleanly, and 'a' closes its scope on exit.
    await routerGo(router, 'b', { id: '1' });
    expect(events).toEqual(['fail-finalizer']);

    // fibers[1] is closeEffect for 'a', fibers[2] is openEffect for 'b'.
    const defectExit = await Effect.runPromise(Fiber.await(fibers[2]));
    expect(Exit.isFailure(defectExit)).toBe(true);

    await routerGo(router, 'a');
    expect(events).toEqual(['fail-finalizer', 'defect-finalizer']);

    stopFail();
    stopDefect();
  });

  it('runs on a custom ManagedRuntime via options.runFork so services are available', async () => {
    const GreeterTag = makeServiceTag<Greeter>('Greeter');

    const runtime = ManagedRuntime.make(
      Layer.succeed(GreeterTag, { greet: (name) => `hello ${name}` }),
    );

    const router = createRouter();
    const messages: string[] = [];

    const scopedWithService: Effect.Effect<void, never, Scope.Scope | Greeter> =
      Effect.gen(function* () {
        const greeter = yield* GreeterTag;
        messages.push(greeter.greet('enter'));
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            messages.push(greeter.greet('exit'));
          }),
        );
      });

    const stop = stateScope(router, 'a', scopedWithService, {
      runFork: runtime.runFork,
    });

    await routerGo(router, 'a');
    await tick(10);
    expect(messages).toEqual(['hello enter']);

    await routerGo(router, 'b', { id: '1' });
    await tick(10);
    expect(messages).toEqual(['hello enter', 'hello exit']);

    stop();
    await runtime.dispose();
  });

  it('enforces service requirements in the type signature', () => {
    const GreeterTag = makeServiceTag<Greeter>('Greeter');
    const OtherTag = makeServiceTag<{ readonly other: number }>('Other');

    const otherRuntime = ManagedRuntime.make(
      Layer.succeed(OtherTag, { other: 1 }),
    );

    const router = createRouter();

    const needsGreeter: Effect.Effect<void, never, Scope.Scope | Greeter> =
      Effect.gen(function* () {
        yield* GreeterTag;
      });

    const typeCheckOnly = () => {
      // @ts-expect-error -- Greeter service requires options.runFork
      stateScope(router, 'a', needsGreeter);
      // @ts-expect-error -- empty options cannot satisfy Greeter service
      stateScope(router, 'a', needsGreeter, {});
      // @ts-expect-error -- Effect.runFork cannot satisfy Greeter service
      stateScope(router, 'a', needsGreeter, { runFork: Effect.runFork });
      // @ts-expect-error -- runtime providing Other cannot satisfy Greeter
      stateScope(router, 'a', needsGreeter, { runFork: otherRuntime.runFork });
    };

    expect(typeCheckOnly).toBeTypeOf('function');
  });

  it('handles re-entrant navigation from inside the effect without deadlock or double-open', async () => {
    const router = createRouter();
    const events: string[] = [];

    const stop = stateScope(
      router,
      'a',
      Effect.gen(function* () {
        events.push('open:a');
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push('close:a');
          }),
        );
        yield* Effect.promise(() => router.stateService.go('b', { id: '1' }));
      }),
    );

    await routerGo(router, 'a');
    await tick(10);

    expect(router.globals.current.name).toBe('b');
    expect(events).toEqual(['open:a', 'close:a']);

    stop();
  });

  it('handles re-entrant navigation to new params of the same state from inside the effect', async () => {
    const router = createRouter();
    const events: string[] = [];
    const secondOpened = Effect.runSync(Deferred.make<void>());

    const stop = stateScope(
      router,
      'b',
      Effect.gen(function* () {
        const id = String(router.globals.params.id);
        events.push(`open:${id}`);
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            events.push(`close:${id}`);
          }),
        );

        if (id === '1') {
          yield* Effect.promise(() => router.stateService.go('b', { id: '2' }));
        } else {
          yield* Deferred.succeed(secondOpened, undefined);
        }
      }),
    );

    await routerGo(router, 'b', { id: '1' });
    await Effect.runPromise(Deferred.await(secondOpened));

    expect(router.globals.params.id).toBe('2');
    expect(events).toEqual(['open:1', 'close:1', 'open:2']);

    stop();
    await tick();
    expect(events).toEqual(['open:1', 'close:1', 'open:2', 'close:2']);
  });

  it('handles re-entrant navigation from inside a finalizer without deadlock or double-open', async () => {
    const router = createRouter();
    const events: string[] = [];
    const secondOpened = Effect.runSync(Deferred.make<void>());
    let opens = 0;

    const stop = stateScope(
      router,
      'a',
      Effect.gen(function* () {
        const count = ++opens;
        events.push(`open:${count}`);

        if (count === 2) {
          yield* Deferred.succeed(secondOpened, undefined);
        }

        yield* Effect.addFinalizer(() =>
          Effect.gen(function* () {
            events.push(`close-start:${count}`);

            if (count === 1) {
              yield* Effect.promise(() => router.stateService.go('a'));
            }

            events.push(`close-end:${count}`);
          }),
        );
      }),
    );

    await routerGo(router, 'a');
    await routerGo(router, 'b', { id: '1' });
    await Effect.runPromise(Deferred.await(secondOpened));

    expect(router.globals.current.name).toBe('a');
    expect(events).toEqual([
      'open:1',
      'close-start:1',
      'close-end:1',
      'open:2',
    ]);

    stop();
    await tick();
    expect(events).toEqual([
      'open:1',
      'close-start:1',
      'close-end:1',
      'open:2',
      'close-start:2',
      'close-end:2',
    ]);
  });
});
