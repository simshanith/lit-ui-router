import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  Context,
  Deferred,
  Effect,
  Exit,
  Layer,
  Logger,
  LogLevel,
  ManagedRuntime,
  Scope,
  SubscriptionRef,
} from 'effect';
import {
  RejectType,
  type StateDeclaration,
  type UIRouter as CoreRouter,
} from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { memoryLocationPlugin as runtimeMemoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin as runtimeUrlRulesPlugin } from 'ui-router-runtime/url-rules';

import { routeRef } from '../route-ref.js';
import { stateScope, type StateScopeRouter } from '../state-scope.js';
import {
  createTestRouter,
  hold,
  routerGo,
  testStates,
  tick,
} from './test-utils.js';

const sharedExtraStates = [...testStates, { name: 'b.other', url: '/other' }];

const coreExtraStates: StateDeclaration[] = [
  ...sharedExtraStates,
  {
    name: 'fails',
    url: '/fails',
    resolve: [
      { token: 'data', resolveFn: () => Promise.reject(new Error('boom')) },
    ],
  },
];

type TestRouter = CoreRouter | RuntimeRouter;

const routersToDispose: TestRouter[] = [];

afterEach(() => {
  for (const router of routersToDispose.splice(0)) {
    router.dispose();
  }
});

interface CoreHarness<R extends TestRouter> {
  readonly name: string;
  readonly createRouter: () => R;
  readonly onBeforeAbort: (router: R, to: string) => void;
  readonly onEnterRedirectOnId: (
    router: R,
    entering: string,
    id: string,
    target: string,
  ) => void;
  readonly holdState: (router: R, state: string) => () => void;
  /** Runs `callback` on success, ahead of the router's own priority-10000 globals update. */
  readonly onEarlySuccess: (router: R, callback: () => void) => () => void;
  readonly spyDisposable: (router: R) => { mock: { calls: unknown[][] } };
  readonly spyOnSuccessDeregister: (router: R) => number[];
}

const coreHarness: CoreHarness<CoreRouter> = {
  name: '@uirouter/core',
  createRouter() {
    const router = createTestRouter(coreExtraStates);
    routersToDispose.push(router);
    router.stateService.defaultErrorHandler(() => {});

    return router;
  },
  onBeforeAbort(router, to) {
    router.transitionService.onBefore({ to }, () => false);
  },
  onEnterRedirectOnId(router, entering, id, target) {
    router.transitionService.onEnter({ entering }, (transition) =>
      transition.params().id === id
        ? transition.router.stateService.target(target)
        : undefined,
    );
  },
  onEarlySuccess(router, callback) {
    // SAFETY: `onSuccess` returns its deregister callback, typed only as `Function` in core.
    return router.transitionService.onSuccess({}, callback, {
      priority: 10001,
    }) as () => void;
  },
  holdState(router, state) {
    return hold(router, state);
  },
  spyDisposable(router) {
    return vi.spyOn(router, 'disposable');
  },
  spyOnSuccessDeregister(router) {
    const deregisterCalls: number[] = [];

    const origOnSuccess = router.transitionService.onSuccess.bind(
      router.transitionService,
    );

    vi.spyOn(router.transitionService, 'onSuccess').mockImplementation(
      (criteria, callback, options) => {
        const index = deregisterCalls.length;
        deregisterCalls.push(0);

        // SAFETY: `onSuccess` returns its deregister callback, typed only as `Function` in core.
        const deregister = origOnSuccess(
          criteria,
          callback,
          options,
        ) as () => void;

        return () => {
          deregisterCalls[index] += 1;
          deregister();
        };
      },
    );

    return deregisterCalls;
  },
};

const runtimeHarness: CoreHarness<RuntimeRouter> = {
  name: 'ui-router-runtime',
  createRouter() {
    const router = new RuntimeRouter();
    routersToDispose.push(router);
    router.plugin(runtimeMemoryLocationPlugin);
    router.plugin(runtimeUrlRulesPlugin);
    router.stateService.defaultErrorHandler(() => {});

    for (const state of sharedExtraStates) {
      router.stateRegistry.register({ ...state });
    }

    router.stateRegistry.register({ name: 'fails', url: '/fails' });
    router.transitionService.onEnter({ entering: 'fails' }, () =>
      Promise.reject(new Error('boom')),
    );

    return router;
  },
  onBeforeAbort(router, to) {
    router.transitionService.onBefore({ to }, () => false);
  },
  onEnterRedirectOnId(router, entering, id, target) {
    router.transitionService.onEnter({ entering }, (transition) =>
      transition.params().id === id
        ? transition.router.stateService.target(target)
        : undefined,
    );
  },
  onEarlySuccess(router, callback) {
    return router.transitionService.onSuccess({}, callback, {
      priority: 10001,
    });
  },
  holdState(router, state) {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    router.transitionService.onEnter({ entering: state }, () => held);

    return release;
  },
  spyDisposable(router) {
    return vi.spyOn(router, 'disposable');
  },
  spyOnSuccessDeregister(router) {
    const deregisterCalls: number[] = [];

    const origOnSuccess = router.transitionService.onSuccess.bind(
      router.transitionService,
    );

    vi.spyOn(router.transitionService, 'onSuccess').mockImplementation(
      (criteria, callback, options) => {
        const index = deregisterCalls.length;
        deregisterCalls.push(0);
        const deregister = origOnSuccess(criteria, callback, options);

        return () => {
          deregisterCalls[index] += 1;
          deregister();
        };
      },
    );

    return deregisterCalls;
  },
};

const makeScope = () => Effect.runSync(Scope.make());

async function openRegistration(eff: Effect.Effect<void, never, Scope.Scope>) {
  const scope = makeScope();
  await Effect.runPromise(Effect.provideService(eff, Scope.Scope, scope));

  return {
    scope,
    close: () => Effect.runPromise(Scope.close(scope, Exit.void)),
  };
}

function makeSignal() {
  const deferred = Effect.runSync(Deferred.make<void>());

  return {
    deferred,
    trigger: Deferred.succeed(deferred, undefined),
    wait: () => Effect.runPromise(Deferred.await(deferred)),
  };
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

interface LoggedEntry {
  readonly isError: boolean;
  readonly message: unknown;
  readonly cause: string;
}

type DualLogger = typeof Logger & {
  replace?: (
    self: Logger.Logger<unknown, unknown>,
    that: Logger.Logger<unknown, unknown>,
  ) => Layer.Layer<never>;
};

type DualLogLevel = typeof LogLevel & {
  readonly Error?: LogLevel.LogLevel;
};

// Effect 4 uses Logger.layer and string log levels; Effect 3 uses Logger.replace and LogLevel.Error.
function makeTestLogger() {
  const entries: LoggedEntry[] = [];
  const compatLogger: DualLogger = Logger;
  const compatLogLevel: DualLogLevel = LogLevel;
  const errorLevel: LogLevel.LogLevel = compatLogLevel.Error ?? 'Error';

  const logger = Logger.make((options) => {
    entries.push({
      isError: options.logLevel === errorLevel,
      message: options.message,
      cause: String(options.cause),
    });
  });

  const layer = compatLogger.replace
    ? compatLogger.replace(Logger.defaultLogger, logger)
    : Logger.layer([logger]);

  return { entries, layer };
}

type DualLayer = typeof Layer & {
  scopedDiscard?: <X, E, R>(
    effect: Effect.Effect<X, E, R>,
  ) => Layer.Layer<never, E, Exclude<R, Scope.Scope>>;
};

// Effect 4 uses Layer.effectDiscard for scoped effects; Effect 3 uses Layer.scopedDiscard.
function scopedDiscardLayer<X, E, R>(
  effect: Effect.Effect<X, E, R>,
): Layer.Layer<never, E, Exclude<R, Scope.Scope>> {
  const compat: DualLayer = Layer;

  return compat.scopedDiscard
    ? compat.scopedDiscard(effect)
    : Layer.effectDiscard(effect);
}

function defineStateScopeSpecs<R extends TestRouter>(harness: CoreHarness<R>) {
  const { createRouter } = harness;

  describe(`stateScope (${harness.name})`, () => {
    it('opens on enter, runs finalizers with a success Exit on exit, re-opens on re-enter, and closes inline when caller scope closes', async () => {
      const router = createRouter();
      const events: string[] = [];
      const exits: Exit.Exit<unknown, unknown>[] = [];

      const reg = await openRegistration(
        stateScope(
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
        ),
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

      // Closing the caller scope awaits the open state scope's finalizers inline.
      await reg.close();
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

      const reg = await openRegistration(
        stateScope(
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
        ),
      );

      await routerGo(router, 'b.child', { id: '1' });
      expect(events).toEqual(['open:b']);

      await routerGo(router, 'b.other', { id: '1' });
      expect(events).toEqual(['open:b']);

      await routerGo(router, 'b.child', { id: '1' });
      expect(events).toEqual(['open:b']);

      await routerGo(router, 'a');
      expect(events).toEqual(['open:b', 'close:b']);

      await reg.close();
    });

    it('opens scopes in registration order, so a child registered before its parent opens first (#3016)', async () => {
      const router = createRouter();
      const events: string[] = [];

      const record = (state: string) =>
        stateScope(
          router,
          state,
          Effect.sync(() => {
            events.push(`open:${state}`);
          }),
        );

      const childFirst = await openRegistration(
        Effect.all([record('b.child'), record('b')], { discard: true }),
      );

      await routerGo(router, 'b.child', { id: '1' });
      expect(events).toEqual(['open:b.child', 'open:b']);

      await childFirst.close();
      await routerGo(router, 'a');
      events.length = 0;

      const parentFirst = await openRegistration(
        Effect.all([record('b'), record('b.child')], { discard: true }),
      );

      await routerGo(router, 'b.child', { id: '1' });
      expect(events).toEqual(['open:b', 'open:b.child']);

      await parentFirst.close();
    });

    it('closes the old scope before opening the new one on param-change re-entry', async () => {
      const router = createRouter();
      const events: string[] = [];
      const releaseClose = makeSignal();
      const closeStarted = makeSignal();
      const secondOpened = makeSignal();

      const reg = await openRegistration(
        stateScope(
          router,
          'b',
          Effect.gen(function* () {
            const id = String(router.globals.params.id);
            events.push(`open:${id}`);

            if (id === '2') {
              yield* secondOpened.trigger;
            }

            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                events.push(`close-start:${id}`);

                if (id === '1') {
                  yield* closeStarted.trigger;
                  yield* Deferred.await(releaseClose.deferred);
                }

                events.push(`close-end:${id}`);
              }),
            );
          }),
        ),
      );

      await routerGo(router, 'b', { id: '1' });
      expect(events).toEqual(['open:1']);

      await routerGo(router, 'b', { id: '2' });
      await closeStarted.wait();
      // Old scope has started closing; new scope waits until old finalizers finish.
      expect(events).toEqual(['open:1', 'close-start:1']);

      Effect.runSync(releaseClose.trigger);
      await secondOpened.wait();
      expect(events).toEqual([
        'open:1',
        'close-start:1',
        'close-end:1',
        'open:2',
      ]);

      await reg.close();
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
      const parentOpened = makeSignal();
      const childOpened = makeSignal();

      const parentReg = await openRegistration(
        stateScope(
          router,
          'b',
          Effect.gen(function* () {
            events.push('open:b');
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                events.push('close:b');
              }),
            );
            yield* parentOpened.trigger;
          }),
        ),
      );

      const childReg = await openRegistration(
        stateScope(
          router,
          'b.child',
          Effect.gen(function* () {
            events.push('open:b.child');
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                events.push('close:b.child');
              }),
            );
            yield* childOpened.trigger;
          }),
        ),
      );

      await Promise.all([parentOpened.wait(), childOpened.wait()]);
      expect(events).toEqual(['open:b', 'open:b.child']);

      await childReg.close();
      await parentReg.close();
      expect(events).toEqual([
        'open:b',
        'open:b.child',
        'close:b.child',
        'close:b',
      ]);
    });

    it('follows the settled state when registered from an onSuccess hook that runs before the router updates its globals', async () => {
      const router = createRouter();
      await routerGo(router, 'a');

      const events: string[] = [];
      const regs: ReturnType<typeof openRegistration>[] = [];

      const track = (state: string) =>
        stateScope(
          router,
          state,
          Effect.gen(function* () {
            events.push(`open:${state}`);
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                events.push(`close:${state}`);
              }),
            );
          }),
        );

      const register = harness.onEarlySuccess(router, () => {
        register();
        expect(router.globals.current.name).toBe('a');
        regs.push(openRegistration(track('a')), openRegistration(track('b')));
      });

      await routerGo(router, 'b', { id: '1' });
      expect(events).toEqual(['open:b']);

      await routerGo(router, 'a');
      expect(events).toEqual(['open:b', 'close:b', 'open:a']);

      await routerGo(router, 'b', { id: '1' });
      expect(events.slice(3).sort()).toEqual(['close:a', 'open:b']);

      for (const reg of await Promise.all(regs)) await reg.close();
      expect(events.at(-1)).toBe('close:b');
    });

    it('opens nothing when the router is disposed in the turn that registers', async () => {
      const router = createRouter();
      await routerGo(router, 'a');
      const events: string[] = [];

      const reg = openRegistration(
        stateScope(
          router,
          'a',
          Effect.sync(() => {
            events.push('open');
          }),
        ),
      );

      router.dispose();
      await (await reg).close();
      await tick();

      expect(events).toEqual([]);
    });

    it('matches exact state names, not globs, both at registration and on transitions', async () => {
      const router = createRouter();
      const events: string[] = [];

      const regBefore = await openRegistration(
        stateScope(
          router,
          'b.**',
          Effect.sync(() => {
            events.push('opened-before');
          }),
        ),
      );

      await routerGo(router, 'b.child', { id: '1' });
      expect(events).toEqual([]);

      const regWhileActive = await openRegistration(
        stateScope(
          router,
          'b.**',
          Effect.sync(() => {
            events.push('opened-while-active');
          }),
        ),
      );

      await tick();
      expect(events).toEqual([]);

      await regWhileActive.close();
      await regBefore.close();
    });

    it('opens and closes nothing on aborted, superseded, redirected, ignored or failed transitions', async () => {
      const router = createRouter();
      const events: string[] = [];

      harness.onBeforeAbort(router, 'b.other');
      harness.onEnterRedirectOnId(router, 'b', 'redirect', 'a');

      const regA = await openRegistration(
        stateScope(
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
        ),
      );

      const regB = await openRegistration(
        stateScope(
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
        ),
      );

      const regOther = await openRegistration(
        stateScope(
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
        ),
      );

      const regFails = await openRegistration(
        stateScope(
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
        ),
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
      const releaseB = harness.holdState(router, 'b');
      const first = router.stateService.go('b', { id: '1' });
      await tick();
      const second = router.stateService.go('c');
      releaseB();
      await expect(first).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await second;
      await tick();
      expect(events).toEqual(['open:a', 'close:a']);

      await regA.close();
      await regB.close();
      await regOther.close();
      await regFails.close();
    });

    it('interrupts both the running body fiber and forkScoped fibers on exit without logging', async () => {
      const router = createRouter();
      const events: string[] = [];
      const logger = makeTestLogger();
      const bodyStarted = makeSignal();
      const scopeClosed = makeSignal();

      const reg = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                events.push('scope-finalizer');
                yield* scopeClosed.trigger;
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
            yield* bodyStarted.trigger;
            yield* Effect.never.pipe(
              Effect.onInterrupt(() =>
                Effect.sync(() => {
                  events.push('body-interrupted');
                }),
              ),
            );
          }),
        ).pipe(Effect.provide(logger.layer)),
      );

      await routerGo(router, 'a');
      await bodyStarted.wait();
      expect(events).toEqual([]);

      await routerGo(router, 'b', { id: '1' });
      await scopeClosed.wait();
      // Body stops before scope closes; scope finalizers run LIFO (forkScoped before addFinalizer).
      expect(events).toEqual([
        'body-interrupted',
        'forked-interrupted',
        'scope-finalizer',
      ]);
      expect(logger.entries).toEqual([]);

      await reg.close();
    });

    it('closing the caller scope removes the hook, closes an open scope inline, and closing twice is harmless', async () => {
      const router = createRouter();
      const events: string[] = [];

      const inactiveReg = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.sync(() => {
            events.push('never');
          }),
        ),
      );

      await inactiveReg.close();
      await inactiveReg.close();

      const reg = await openRegistration(
        stateScope(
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
        ),
      );

      await routerGo(router, 'a');
      expect(events).toEqual(['open']);

      await reg.close();
      await reg.close();
      expect(events).toEqual(['open', 'close']);

      await routerGo(router, 'b', { id: '1' });
      await routerGo(router, 'a');
      expect(events).toEqual(['open', 'close']);
    });

    it('closing the caller scope awaits an in-flight state close before returning', async () => {
      const router = createRouter();
      const events: string[] = [];
      const closeStarted = makeSignal();
      const releaseClose = makeSignal();

      const reg = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            events.push('open');
            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                events.push('close-start');
                yield* closeStarted.trigger;
                yield* Deferred.await(releaseClose.deferred);
                events.push('close-end');
              }),
            );
          }),
        ),
      );

      await routerGo(router, 'a');
      await routerGo(router, 'b', { id: '1' });
      await closeStarted.wait();

      let callerClosed = false;

      const closing = reg.close().then(() => {
        callerClosed = true;
      });

      await tick();
      expect(callerClosed).toBe(false);
      expect(events).toEqual(['open', 'close-start']);

      Effect.runSync(releaseClose.trigger);
      await closing;
      expect(callerClosed).toBe(true);
      expect(events).toEqual(['open', 'close-start', 'close-end']);
    });

    it('supports closing the caller scope from inside the body or a finalizer via a detached fiber', async () => {
      const router = createRouter();
      const events: string[] = [];

      // Close from inside the body (detached fiber so it does not self-deadlock on FiberSet).
      const bodyScope = makeScope();
      const bodyCloseDone = makeSignal();

      await Effect.runPromise(
        Effect.provideService(
          stateScope(
            router,
            'a',
            Effect.gen(function* () {
              events.push('body:open');
              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  events.push('body:close');
                }),
              );
              Effect.runFork(
                Scope.close(bodyScope, Exit.void).pipe(
                  Effect.ensuring(bodyCloseDone.trigger),
                ),
              );
              yield* Effect.never.pipe(
                Effect.onInterrupt(() =>
                  Effect.sync(() => {
                    events.push('body:interrupted');
                  }),
                ),
              );
            }),
          ),
          Scope.Scope,
          bodyScope,
        ),
      );

      await routerGo(router, 'a');
      await bodyCloseDone.wait();
      expect(events).toEqual(['body:open', 'body:interrupted', 'body:close']);

      // Close from inside a state finalizer.
      const finScope = makeScope();
      const finCloseDone = makeSignal();

      await Effect.runPromise(
        Effect.provideService(
          stateScope(
            router,
            'b',
            Effect.gen(function* () {
              events.push('fin:open');
              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  events.push('fin:close');
                  Effect.runFork(
                    Scope.close(finScope, Exit.void).pipe(
                      Effect.ensuring(finCloseDone.trigger),
                    ),
                  );
                }),
              );
            }),
          ),
          Scope.Scope,
          finScope,
        ),
      );

      await routerGo(router, 'b', { id: '1' });
      await routerGo(router, 'a');
      await finCloseDone.wait();
      expect(events).toEqual([
        'body:open',
        'body:interrupted',
        'body:close',
        'fin:open',
        'fin:close',
      ]);
    });

    it('skips opening a queued re-entry if the state exits before the prior close finishes', async () => {
      const router = createRouter();
      const events: string[] = [];
      const closeStarted = makeSignal();
      const releaseClose = makeSignal();
      const closeFinished = makeSignal();

      const reg = await openRegistration(
        stateScope(
          router,
          'b',
          Effect.gen(function* () {
            const id = String(router.globals.params.id);
            events.push(`open:${id}`);
            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                events.push(`close-start:${id}`);

                if (id === '1') {
                  yield* closeStarted.trigger;
                  yield* Deferred.await(releaseClose.deferred);
                }

                events.push(`close-end:${id}`);

                if (id === '1') {
                  yield* closeFinished.trigger;
                }
              }),
            );
          }),
        ),
      );

      await routerGo(router, 'b', { id: '1' });
      await routerGo(router, 'b', { id: '2' });
      await closeStarted.wait();
      // Leave 'b' while id=1 is still closing; id=2 must never open.
      await routerGo(router, 'a');

      Effect.runSync(releaseClose.trigger);
      await closeFinished.wait();
      await tick();
      expect(events).toEqual(['open:1', 'close-start:1', 'close-end:1']);

      await reg.close();
    });

    it('sequences rapid exit/enter/exit/enter with a slow finalizer without extra opens', async () => {
      const router = createRouter();
      const events: string[] = [];
      const closeStarted = makeSignal();
      const releaseClose = makeSignal();
      const secondOpened = makeSignal();
      let opens = 0;

      const reg = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            const count = ++opens;
            events.push(`open:${count}`);

            if (count === 2) {
              yield* secondOpened.trigger;
            }

            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                events.push(`close-start:${count}`);

                if (count === 1) {
                  yield* closeStarted.trigger;
                  yield* Deferred.await(releaseClose.deferred);
                }

                events.push(`close-end:${count}`);
              }),
            );
          }),
        ),
      );

      await routerGo(router, 'a');
      await routerGo(router, 'b', { id: '1' });
      await closeStarted.wait();

      // Rapid enter -> exit -> enter while the first close is still held.
      await routerGo(router, 'a');
      await routerGo(router, 'b', { id: '1' });
      await routerGo(router, 'a');

      Effect.runSync(releaseClose.trigger);
      await secondOpened.wait();
      await tick();

      expect(events).toEqual([
        'open:1',
        'close-start:1',
        'close-end:1',
        'open:2',
      ]);

      await reg.close();
      expect(events).toEqual([
        'open:1',
        'close-start:1',
        'close-end:1',
        'open:2',
        'close-start:2',
        'close-end:2',
      ]);
    });

    it('logs failing bodies, dying bodies, and dying finalizers through the caller logger without breaking the router', async () => {
      const router = createRouter();
      const events: string[] = [];
      const logger = makeTestLogger();
      const failBodyDone = makeSignal();
      const defectBodyDone = makeSignal();
      const finalizerExitDone = makeSignal();

      const regFail = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                events.push('fail-finalizer');
              }),
            );
            yield* failBodyDone.trigger;

            return yield* Effect.fail('boom-error');
          }),
        ).pipe(Effect.provide(logger.layer)),
      );

      const regDefect = await openRegistration(
        stateScope(
          router,
          'b',
          Effect.gen(function* () {
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                events.push('defect-finalizer');
              }),
            );
            yield* defectBodyDone.trigger;

            return yield* Effect.die(new Error('boom-defect'));
          }),
        ).pipe(Effect.provide(logger.layer)),
      );

      const regDyingFinalizer = await openRegistration(
        stateScope(
          router,
          'b.other',
          Effect.gen(function* () {
            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                events.push('dying-finalizer');
                yield* finalizerExitDone.trigger;

                return yield* Effect.die(new Error('boom-finalizer'));
              }),
            );
          }),
        ).pipe(Effect.provide(logger.layer)),
      );

      await routerGo(router, 'a');
      await failBodyDone.wait();
      await tick();

      expect(events).toEqual([]);
      expect(logger.entries).toHaveLength(1);
      expect(logger.entries[0].isError).toBe(true);
      expect(logger.entries[0].message).toEqual(['stateScope(a)']);
      expect(logger.entries[0].cause).toContain('boom-error');

      // Router still navigates cleanly, 'a' closes its scope, and 'b' dies in body.
      await routerGo(router, 'b.other', { id: '1' });
      await defectBodyDone.wait();
      await tick();

      expect(events).toEqual(['fail-finalizer']);
      expect(logger.entries).toHaveLength(2);
      expect(logger.entries[1].isError).toBe(true);
      expect(logger.entries[1].message).toEqual(['stateScope(b)']);
      expect(logger.entries[1].cause).toContain('boom-defect');

      // Exiting 'b.other' runs the dying finalizer and logs it without breaking navigation.
      await routerGo(router, 'b.child', { id: '1' });
      await finalizerExitDone.wait();
      await tick();

      expect(events).toEqual(['fail-finalizer', 'dying-finalizer']);
      expect(logger.entries).toHaveLength(3);
      expect(logger.entries[2].isError).toBe(true);
      expect(logger.entries[2].message).toEqual(['stateScope(b.other)']);
      expect(logger.entries[2].cause).toContain('boom-finalizer');

      await routerGo(router, 'a');
      expect(events).toEqual([
        'fail-finalizer',
        'dying-finalizer',
        'defect-finalizer',
      ]);

      await regFail.close();
      await regDefect.close();
      await regDyingFinalizer.close();
    });

    it('works with Layer.scopedDiscard and ManagedRuntime so caller services reach the body and finalizers', async () => {
      const GreeterTag = makeServiceTag<Greeter>('Greeter');
      const router = createRouter();
      const messages: string[] = [];
      const entered = makeSignal();
      const exited = makeSignal();

      const scopedWithService: Effect.Effect<
        void,
        never,
        Scope.Scope | Greeter
      > = Effect.gen(function* () {
        const greeter = yield* GreeterTag;
        messages.push(greeter.greet('enter'));
        yield* Effect.addFinalizer(() =>
          Effect.gen(function* () {
            messages.push(greeter.greet('exit'));
            yield* exited.trigger;
          }),
        );
        yield* entered.trigger;
      });

      const appLayer = scopedDiscardLayer(
        stateScope(router, 'a', scopedWithService),
      ).pipe(
        Layer.provide(
          Layer.succeed(GreeterTag, { greet: (name) => `hello ${name}` }),
        ),
      );

      const runtime = ManagedRuntime.make(appLayer);
      // Ensure the layer is built before navigating.
      await runtime.runPromise(Effect.void);

      await routerGo(router, 'a');
      await entered.wait();
      expect(messages).toEqual(['hello enter']);

      await routerGo(router, 'b', { id: '1' });
      await exited.wait();
      expect(messages).toEqual(['hello enter', 'hello exit']);

      // Re-enter 'a', then dispose the runtime to verify Layer cleanup closes the state scope inline.
      await routerGo(router, 'a');
      await runtime.dispose();
      expect(messages).toEqual([
        'hello enter',
        'hello exit',
        'hello enter',
        'hello exit',
      ]);
    });

    it('preserves service requirements in the returned Effect R channel', () => {
      const GreeterTag = makeServiceTag<Greeter>('Greeter');
      const OtherTag = makeServiceTag<{ readonly other: number }>('Other');

      const router = createRouter();

      const needsGreeter: Effect.Effect<void, never, Scope.Scope | Greeter> =
        Effect.gen(function* () {
          yield* GreeterTag;
        });

      const registered = stateScope(router, 'a', needsGreeter);

      const typeCheckOnly = () => {
        const withOther = Effect.scoped(registered).pipe(
          Effect.provideService(OtherTag, { other: 1 }),
        );

        // @ts-expect-error -- Greeter service is still required after Effect.scoped
        void Effect.runPromise(Effect.scoped(registered));
        // @ts-expect-error -- providing Other cannot satisfy Greeter
        void Effect.runPromise(withOther);
        // Providing Greeter satisfies R cleanly.
        void Effect.runPromise(
          Effect.scoped(registered).pipe(
            Effect.provideService(GreeterTag, { greet: (n) => n }),
          ),
        );
      };

      expect(typeCheckOnly).toBeTypeOf('function');
    });

    it('closes the open scope on router.dispose(), registers only one disposable per router, and removes ended registrations', async () => {
      const router = createRouter();
      const disposableSpy = harness.spyDisposable(router);
      const deregisterCalls = harness.spyOnSuccessDeregister(router);

      const events: string[] = [];
      const disposedClosed = makeSignal();

      // Registration 1: ended before router.dispose().
      const regEnded = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            events.push('open:ended');
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                events.push('close:ended');
              }),
            );
          }),
        ),
      );

      // Registration 2: still active when router.dispose() runs.
      const regActive = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            events.push('open:active');
            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                events.push('close:active');
                yield* disposedClosed.trigger;
              }),
            );
            yield* Effect.never.pipe(
              Effect.onInterrupt(() =>
                Effect.sync(() => {
                  events.push('interrupt:active');
                }),
              ),
            );
          }),
        ),
      );

      // Registration 3: open registration on an inactive state when router.dispose() runs.
      const regInactive = await openRegistration(
        stateScope(
          router,
          'b',
          Effect.sync(() => {
            events.push('open:inactive');
          }),
        ),
      );

      // Only one router disposable is registered across multiple registrations.
      expect(disposableSpy.mock.calls).toHaveLength(1);

      await routerGo(router, 'a');
      expect(events).toEqual(['open:ended', 'open:active']);

      await regEnded.close();
      expect(events).toEqual(['open:ended', 'open:active', 'close:ended']);
      expect(deregisterCalls[0]).toBe(1);

      router.dispose();
      await disposedClosed.wait();

      expect(events).toEqual([
        'open:ended',
        'open:active',
        'close:ended',
        'interrupt:active',
        'close:active',
      ]);
      // Ended registration was removed from the dispose set, so router.dispose() did not call it again.
      expect(deregisterCalls[0]).toBe(1);
      expect(deregisterCalls[1]).toBe(1);
      expect(deregisterCalls[2]).toBe(1);

      // Closing the remaining caller scopes afterward is clean.
      await regActive.close();
      await regInactive.close();
    });

    it('starts the body after later-registered onSuccess hooks settle so routeRef sees the current route on both majors', async () => {
      const router = createRouter();
      const seen: (string | undefined)[] = [];
      const firstSeen = makeSignal();
      const secondSeen = makeSignal();

      // Register stateScope BEFORE routeRef(router) is ever touched so routeRef's onSuccess hook runs after stateScope's.
      const reg = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            const snapshot = yield* SubscriptionRef.get(routeRef(router));
            seen.push(snapshot.current?.name);

            if (seen.length === 1) {
              yield* firstSeen.trigger;
            } else {
              yield* secondSeen.trigger;
            }
          }),
        ),
      );

      // Touch routeRef now so its onSuccess hook is registered strictly after stateScope's hook.
      routeRef(router);

      await routerGo(router, 'a');
      await firstSeen.wait();

      await routerGo(router, 'b', { id: '1' });
      await routerGo(router, 'a');
      await secondSeen.wait();

      expect(seen).toEqual(['a', 'a']);

      await reg.close();
    });

    it('closes and reopens on reload: true and keeps a parent above reload: child open', async () => {
      const router = createRouter();
      const events: string[] = [];

      const regParent = await openRegistration(
        stateScope(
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
        ),
      );

      const regChild = await openRegistration(
        stateScope(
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
        ),
      );

      await routerGo(router, 'b.child', { id: '1' });
      expect(events).toEqual(['open:b', 'open:b.child']);

      // Partial reload of 'b.child': child closes and reopens; parent 'b' stays open.
      await router.stateService.go(
        'b.child',
        { id: '1' },
        { reload: 'b.child' },
      );
      await tick();
      expect(events).toEqual([
        'open:b',
        'open:b.child',
        'close:b.child',
        'open:b.child',
      ]);

      // Full reload: true closes and reopens both parent 'b' and 'b.child'.
      await router.stateService.go('b.child', { id: '1' }, { reload: true });
      await tick();
      expect(events).toEqual([
        'open:b',
        'open:b.child',
        'close:b.child',
        'open:b.child',
        'close:b',
        'close:b.child',
        'open:b',
        'open:b.child',
      ]);

      await regChild.close();
      await regParent.close();
    });

    it('keeps two registrations on the same state independent', async () => {
      const router = createRouter();
      const events: string[] = [];

      const reg1 = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            events.push('open:1');
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                events.push('close:1');
              }),
            );
          }),
        ),
      );

      const reg2 = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            events.push('open:2');
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                events.push('close:2');
              }),
            );
          }),
        ),
      );

      await routerGo(router, 'a');
      expect(events).toEqual(['open:1', 'open:2']);

      // Closing reg1 closes only reg1; reg2 remains open and continues tracking transitions.
      await reg1.close();
      expect(events).toEqual(['open:1', 'open:2', 'close:1']);

      await routerGo(router, 'b', { id: '1' });
      expect(events).toEqual(['open:1', 'open:2', 'close:1', 'close:2']);

      await routerGo(router, 'a');
      expect(events).toEqual([
        'open:1',
        'open:2',
        'close:1',
        'close:2',
        'open:2',
      ]);

      await reg2.close();
      expect(events).toEqual([
        'open:1',
        'open:2',
        'close:1',
        'close:2',
        'open:2',
        'close:2',
      ]);
    });

    it('handles re-entrant navigation from inside the effect without deadlock or double-open', async () => {
      const router = createRouter();
      const events: string[] = [];
      const closed = makeSignal();

      const reg = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            events.push('open:a');
            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                events.push('close:a');
                yield* closed.trigger;
              }),
            );
            yield* Effect.promise(async () => {
              await router.stateService.go('b', { id: '1' });
            });
          }),
        ),
      );

      await routerGo(router, 'a');
      await closed.wait();

      expect(router.globals.current.name).toBe('b');
      expect(events).toEqual(['open:a', 'close:a']);

      await reg.close();
    });

    it('handles re-entrant navigation to new params of the same state from inside the effect', async () => {
      const router = createRouter();
      const events: string[] = [];
      const secondOpened = makeSignal();

      const reg = await openRegistration(
        stateScope(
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
              yield* Effect.promise(async () => {
                await router.stateService.go('b', { id: '2' });
              });
            } else {
              yield* secondOpened.trigger;
            }
          }),
        ),
      );

      await routerGo(router, 'b', { id: '1' });
      await secondOpened.wait();

      expect(router.globals.params.id).toBe('2');
      expect(events).toEqual(['open:1', 'close:1', 'open:2']);

      await reg.close();
      expect(events).toEqual(['open:1', 'close:1', 'open:2', 'close:2']);
    });

    it('handles re-entrant navigation from inside a finalizer without deadlock or double-open', async () => {
      const router = createRouter();
      const events: string[] = [];
      const secondOpened = makeSignal();
      let opens = 0;

      const reg = await openRegistration(
        stateScope(
          router,
          'a',
          Effect.gen(function* () {
            const count = ++opens;
            events.push(`open:${count}`);

            if (count === 2) {
              yield* secondOpened.trigger;
            }

            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                events.push(`close-start:${count}`);

                if (count === 1) {
                  yield* Effect.promise(async () => {
                    await router.stateService.go('a');
                  });
                }

                events.push(`close-end:${count}`);
              }),
            );
          }),
        ),
      );

      await routerGo(router, 'a');
      await routerGo(router, 'b', { id: '1' });
      await secondOpened.wait();

      expect(router.globals.current.name).toBe('a');
      expect(events).toEqual([
        'open:1',
        'close-start:1',
        'close-end:1',
        'open:2',
      ]);

      await reg.close();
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
}

describe('stateScope on a stub router', () => {
  it('closes the open scope before opening another when a state is entered without an exit', async () => {
    const enter = { exiting: [], entering: [{ state: { name: 'a' } }] };
    let succeed!: () => void;

    const router: StateScopeRouter = {
      disposable() {},
      stateRegistry: { get: () => null },
      stateService: { includes: () => false },
      transitionService: {
        onSuccess(_criteria, callback) {
          succeed = () => callback({ treeChanges: () => enter });

          return () => {};
        },
      },
    };

    const events: string[] = [];
    let opens = 0;

    const reg = await openRegistration(
      stateScope(
        router,
        'a',
        Effect.gen(function* () {
          const count = ++opens;
          events.push(`open:${count}`);
          yield* Effect.addFinalizer(() =>
            Effect.sync(() => {
              events.push(`close:${count}`);
            }),
          );
        }),
      ),
    );

    await tick();
    succeed();
    await tick();
    succeed();
    await tick();
    expect(events).toEqual(['open:1', 'close:1', 'open:2']);

    await reg.close();
    expect(events).toEqual(['open:1', 'close:1', 'open:2', 'close:2']);
  });
});

defineStateScopeSpecs(coreHarness);

defineStateScopeSpecs(runtimeHarness);
