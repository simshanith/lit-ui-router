import { afterEach, describe, expect, it } from 'vitest';
import {
  Cause,
  Data,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Scope,
  SubscriptionRef,
} from 'effect';
import {
  Rejection as CoreRejection,
  UIRouter as CoreRouter,
  memoryLocationPlugin as coreMemoryLocationPlugin,
  servicesPlugin as coreServicesPlugin,
} from '@uirouter/core';
import {
  Rejection as FloorRejection,
  UIRouter as FloorRouter,
  memoryLocationPlugin as floorMemoryLocationPlugin,
  servicesPlugin as floorServicesPlugin,
} from '@uirouter/core-floor';
import {
  Rejection as RuntimeRejection,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';
import { memoryLocationPlugin as runtimeMemoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin as runtimeUrlRulesPlugin } from 'ui-router-runtime/url-rules';

import type { RouterRejection } from '@repo/router-types';
import * as RejectType from '@repo/transition-status/transition-reject-type';

import {
  causeOf,
  declaredResolves,
  effectResolve,
  go,
  type GoError,
  type GoRouter,
  onBefore,
  onEnter,
  onStart,
  onSuccess,
  redirect,
  abort,
  pendingRef,
  resolve,
  type ResolveLiteral,
  type ResolveRouter,
  type ResolveTransition,
} from '../index.js';
import { tick } from './test-utils.js';

interface TestState {
  readonly name: string;
  readonly url?: string;
  readonly abstract?: boolean;
  readonly resolve?: ResolveLiteral[];
}

type TestRouter = ResolveRouter &
  GoRouter & {
    dispose(): void;
  };

interface Adapter {
  readonly name: string;
  readonly createRouter: (extra?: readonly TestState[]) => TestRouter;
  readonly isRejection: (value: unknown) => value is RouterRejection;
  readonly aborted: () => RouterRejection;
  readonly invalid: () => RouterRejection;
  readonly ignored: () => RouterRejection;
}

const baseStates: readonly TestState[] = [
  { name: 'home', url: '/home' },
  { name: 'a', url: '/a' },
  { name: 'b', url: '/b' },
  { name: 'abs', url: '/abs', abstract: true },
];

const routers: TestRouter[] = [];

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

const adapters: readonly Adapter[] = [
  {
    name: '@uirouter/core',
    createRouter(extra = []) {
      const router = new CoreRouter();
      router.plugin(coreServicesPlugin);
      router.plugin(coreMemoryLocationPlugin);
      router.stateService.defaultErrorHandler(() => {});

      for (const state of [...baseStates, ...extra]) {
        router.stateRegistry.register({ ...state, resolve: state.resolve });
      }

      routers.push(router);

      return router;
    },
    isRejection: (value): value is RouterRejection =>
      value instanceof CoreRejection,
    aborted: () => CoreRejection.aborted(),
    invalid: () => CoreRejection.invalid('forged'),
    ignored: () => CoreRejection.ignored(),
  },
  {
    name: '@uirouter/core peer floor',
    createRouter(extra = []) {
      const router = new FloorRouter();
      router.plugin(floorServicesPlugin);
      router.plugin(floorMemoryLocationPlugin);
      router.stateService.defaultErrorHandler(() => {});

      for (const state of [...baseStates, ...extra]) {
        router.stateRegistry.register({ ...state, resolve: state.resolve });
      }

      routers.push(router);

      return router;
    },
    isRejection: (value): value is RouterRejection =>
      value instanceof FloorRejection,
    aborted: () => FloorRejection.aborted(),
    invalid: () => FloorRejection.invalid('forged'),
    ignored: () => FloorRejection.ignored(),
  },
  {
    name: 'ui-router-runtime',
    createRouter(extra = []) {
      const router = new RuntimeRouter();
      router.plugin(runtimeMemoryLocationPlugin);
      router.plugin(runtimeUrlRulesPlugin);
      router.plugin(resolvesPlugin);
      router.stateService.defaultErrorHandler(() => {});

      for (const state of [...baseStates, ...extra]) {
        router.stateRegistry.register({ ...state, resolve: state.resolve });
      }

      routers.push(router);

      return router;
    },
    isRejection: (value): value is RouterRejection =>
      value instanceof RuntimeRejection,
    aborted: () => RuntimeRejection.aborted(),
    invalid: () => RuntimeRejection.invalid('forged'),
    ignored: () => RuntimeRejection.ignored(),
  },
];

class Denied extends Data.TaggedError('Denied')<{
  readonly message: string;
}> {}

function openScope() {
  const scope = Effect.runSync(Scope.make());

  return {
    run: <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) =>
      Effect.runPromise(Effect.provideService(effect, Scope.Scope, scope)),
    close: () => Effect.runPromise(Scope.close(scope, Exit.void)),
  };
}

function makeSignal() {
  const deferred = Effect.runSync(Deferred.make<void>());

  return {
    trigger: Deferred.succeed(deferred, undefined).pipe(Effect.asVoid),
    wait: () => Effect.runPromise(Deferred.await(deferred)),
  };
}

const failureOfGo = (
  router: TestRouter,
  to: string,
): Promise<GoError | undefined> =>
  Effect.runPromise(
    go(router, to).pipe(
      Effect.match({
        onFailure: (error): GoError | undefined => error,
        onSuccess: () => undefined,
      }),
    ),
  );

async function rejectionOfNavigation(
  router: TestRouter,
  to: string,
): Promise<RouterRejection> {
  try {
    await router.stateService.go(to);
  } catch (error) {
    // SAFETY: both cores reject a navigation with their `Rejection`.
    return error as RouterRejection;
  }

  throw new Error('Expected the navigation to reject');
}

// oxlint-disable-next-line anti-slop/no-unknown-returns -- a rejection reason, which each spec then compares
async function reasonOf(promise: PromiseLike<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }

  throw new Error('Expected the promise to reject');
}

for (const adapter of adapters) {
  describe(`failure model (${adapter.name})`, () => {
    it('puts the value a hook failed with in rejection.detail and keeps its Cause for causeOf', async () => {
      const router = adapter.createRouter();
      const denied = new Denied({ message: 'not yours' });
      const reg = openScope();
      await reg.run(onStart(router, { to: 'a' }, () => Effect.fail(denied)));

      const rejection = await rejectionOfNavigation(router, 'a');

      expect(adapter.isRejection(rejection)).toBe(true);
      expect(rejection.type).toBe(RejectType.ERROR);
      expect(rejection.detail).toBe(denied);

      const cause = causeOf(rejection.detail);
      expect(Cause.isCause(cause)).toBe(true);
      expect(Cause.squash(cause!)).toBe(denied);

      await reg.close();
    });

    it('fails go with a TransitionError whose cause is the value, and causeOf reads its Cause', async () => {
      const router = adapter.createRouter();
      const denied = new Denied({ message: 'not yours' });
      const reg = openScope();
      await reg.run(
        onEnter(router, { entering: 'a' }, () => Effect.fail(denied)),
      );

      const error = await failureOfGo(router, 'a');

      expect(error?._tag).toBe('TransitionError');
      expect(error?.message).toBe('not yours');
      expect(error?.rejection.type).toBe(RejectType.ERROR);
      expect(error?.rejection.detail).toBe(denied);

      if (error?._tag !== 'TransitionError') throw new Error('unreachable');

      expect(error.cause).toBe(denied);
      expect(Cause.squash(causeOf(error.cause)!)).toBe(denied);
      const json = error.toJSON();
      expect(json._tag).toBe('TransitionError');
      expect(json.message).toBe('not yours');
      expect(json.rejectType).toBe(RejectType.ERROR);

      await reg.close();
    });

    it('keeps a primitive failure as the detail, with no Cause to read back', async () => {
      const router = adapter.createRouter();
      const reg = openScope();
      await reg.run(onBefore(router, { to: 'a' }, () => Effect.fail('denied')));

      const error = await failureOfGo(router, 'a');

      expect(error?._tag).toBe('TransitionError');
      expect(error?.message).toBe('denied');
      expect(error?.rejection.detail).toBe('denied');
      expect(causeOf(error?.rejection.detail)).toBeUndefined();
      expect(causeOf(undefined)).toBeUndefined();
      expect(causeOf(new Error('never failed a hook'))).toBeUndefined();

      await reg.close();
    });

    it('puts the value a hook died with in the detail, for a defect and for a synchronous throw', async () => {
      const router = adapter.createRouter();
      const defect = new TypeError('defect');
      const thrown = new RangeError('thrown');
      const reg = openScope();

      await reg.run(
        Effect.all([
          onStart(router, { to: 'a' }, () => Effect.die(defect)),
          onStart(router, { to: 'b' }, () => {
            throw thrown;
          }),
        ]),
      );

      const died = await failureOfGo(router, 'a');
      expect(died?._tag).toBe('TransitionError');
      expect(died?.rejection.detail).toBe(defect);
      expect(died?.message).toBe('defect');
      expect(Cause.squash(causeOf(defect)!)).toBe(defect);

      const threw = await failureOfGo(router, 'b');
      expect(threw?.rejection.detail).toBe(thrown);
      expect(Cause.squash(causeOf(thrown)!)).toBe(thrown);

      await reg.close();
    });

    it('keeps the latest Cause when one object fails twice', async () => {
      const router = adapter.createRouter();
      const shared = new Denied({ message: 'shared' });
      const reg = openScope();
      await reg.run(onStart(router, { to: 'a' }, () => Effect.fail(shared)));

      await failureOfGo(router, 'a');
      const first = causeOf(shared);
      await failureOfGo(router, 'a');

      expect(causeOf(shared)).not.toBe(first);
      expect(Cause.squash(causeOf(shared)!)).toBe(shared);

      await reg.close();
    });

    it("wraps a failure that is the router's own Rejection, so a hook cannot forge an abort or an invalid target", async () => {
      const router = adapter.createRouter();
      const forgedAbort = adapter.aborted();
      const forgedInvalid = adapter.invalid();
      const reg = openScope();

      await reg.run(
        Effect.all([
          onStart(router, { to: 'a' }, () => Effect.fail(forgedAbort)),
          onStart(router, { to: 'b' }, () => Effect.die(forgedInvalid)),
        ]),
      );

      const rejection = await rejectionOfNavigation(router, 'a');
      expect(rejection).not.toBe(forgedAbort);
      expect(rejection.type).toBe(RejectType.ERROR);
      expect(rejection.detail).toBeInstanceOf(Error);
      expect(rejection.detail).toMatchObject({
        message: 'An Effect failed with a transition Rejection',
        cause: forgedAbort,
      });
      expect(Cause.squash(causeOf(rejection.detail)!)).toBe(forgedAbort);

      const aborted = await failureOfGo(router, 'a');
      expect(aborted?._tag).toBe('TransitionError');

      const invalid = await failureOfGo(router, 'b');
      expect(invalid?._tag).toBe('TransitionError');
      expect(invalid?.rejection.detail).toMatchObject({ cause: forgedInvalid });

      await reg.close();
    });

    it('does not mistake a hook failure on an invalid target for TransitionInvalid', async () => {
      const router = adapter.createRouter();

      const plain = await failureOfGo(router, 'abs');
      expect(plain?._tag).toBe('TransitionInvalid');

      const echoed = new Error(String(plain?.rejection.detail));
      const reg = openScope();
      await reg.run(onBefore(router, { to: 'abs' }, () => Effect.fail(echoed)));

      const failed = await failureOfGo(router, 'abs');
      expect(failed?._tag).toBe('TransitionError');
      expect(failed?.rejection.detail).toBe(echoed);

      await reg.close();

      const after = await failureOfGo(router, 'abs');
      expect(after?._tag).toBe('TransitionInvalid');
    });

    it('rejects resolvable.promise and getAsync with the value a resolve failed with', async () => {
      const router = adapter.createRouter();
      const denied = new Denied({ message: 'no data' });
      const seen: unknown[] = [];
      const reg = openScope();

      await reg.run(
        Effect.all([
          resolve(router, 'a', 'data', () => Effect.fail(denied)),
          resolve(router, 'b', 'later', () => Effect.fail(denied), {
            policy: { async: 'NOWAIT' },
          }),
          onEnter(router, { entering: 'b' }, (transition) =>
            Effect.promise(async () => {
              // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
              const promise = (transition as ResolveTransition)
                .injector()
                .get<Promise<unknown>>('later');

              seen.push(await reasonOf(promise));
            }),
          ),
        ]),
      );

      router.transitionService.onBefore({ to: 'a' }, async (transition) => {
        // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
        const injector = (transition as ResolveTransition).injector();
        seen.push(await reasonOf(injector.getAsync('data')));

        return false;
      });

      const aborted = await failureOfGo(router, 'a');
      expect(aborted?._tag).toBe('TransitionAborted');
      expect(seen).toEqual([denied]);
      expect(Cause.squash(causeOf(seen[0])!)).toBe(denied);

      const unhandled: unknown[] = [];
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- an unhandled rejection reason
      const onUnhandled = (reason: unknown) => unhandled.push(reason);
      process.on('unhandledRejection', onUnhandled);

      try {
        await Effect.runPromise(go(router, 'b'));
        await tick();
        await tick();
      } finally {
        process.off('unhandledRejection', onUnhandled);
      }

      expect(seen).toEqual([denied, denied]);
      // The router drops a `.then` on a NOWAIT resolve each time it walks the path; a failure there is reported.
      expect(unhandled.length).toBeGreaterThan(0);
      expect(new Set(unhandled)).toEqual(new Set([denied]));

      await reg.close();
    });

    it('fails go with the value an eager WAIT resolve failed with', async () => {
      const router = adapter.createRouter();
      const denied = new Denied({ message: 'no data' });
      const reg = openScope();
      await reg.run(resolve(router, 'a', 'data', () => Effect.fail(denied)));

      const error = await failureOfGo(router, 'a');

      expect(error?._tag).toBe('TransitionError');
      expect(error?.rejection.detail).toBe(denied);
      expect(Cause.squash(causeOf(error?.rejection.detail)!)).toBe(denied);

      await reg.close();
    });

    it('skips the dependents of a superseded resolve and fails go as TransitionSuperseded', async () => {
      const ran: string[] = [];

      const router = adapter.createRouter([
        {
          name: 'c',
          url: '/c',
          resolve: [
            {
              token: 'plainDependent',
              deps: ['user'],
              resolveFn: () => ran.push('plain'),
            },
          ],
        },
      ]);

      const started = makeSignal();
      const interrupted = makeSignal();
      const seen: unknown[] = [];
      const reg = openScope();

      await reg.run(
        Effect.all([
          resolve(router, 'c', 'user', () =>
            Effect.gen(function* () {
              yield* started.trigger;
              yield* Effect.never;
            }).pipe(Effect.onInterrupt(() => interrupted.trigger)),
          ),
          resolve(
            router,
            'c',
            'effectDependent',
            () => Effect.sync(() => ran.push('effect')),
            { deps: ['user'] },
          ),
        ]),
      );

      router.transitionService.onStart({ to: 'c' }, (transition) => {
        // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
        const injector = (transition as ResolveTransition).injector();
        void reasonOf(injector.getAsync('user')).then((reason) =>
          seen.push(reason),
        );
      });

      const older = Effect.runPromise(
        go(router, 'c').pipe(
          Effect.match({
            onFailure: (error): GoError | undefined => error,
            onSuccess: () => undefined,
          }),
        ),
      );

      await started.wait();
      await tick();
      await Effect.runPromise(go(router, 'b'));

      const error = await older;
      await interrupted.wait();

      expect(error?._tag).toBe('TransitionSuperseded');
      expect(error?.rejection.type).toBe(RejectType.SUPERSEDED);
      expect(adapter.isRejection(error?.rejection)).toBe(true);
      expect(ran).toEqual([]);
      expect(seen).toHaveLength(1);
      expect(adapter.isRejection(seen[0])).toBe(true);
      expect(seen[0]).toMatchObject({ type: RejectType.SUPERSEDED });
      expect(causeOf(seen[0])).toBeUndefined();
      expect(router.globals.current?.name).toBe('b');

      await reg.close();
    });

    it('interrupts a running resolve when its go is interrupted, and the navigation stays an abort', async () => {
      const ran: string[] = [];

      const router = adapter.createRouter([
        {
          name: 'c',
          url: '/c',
          resolve: [
            {
              token: 'plainDependent',
              deps: ['user'],
              resolveFn: () => ran.push('plain'),
            },
          ],
        },
      ]);

      const started = makeSignal();
      const interrupted = makeSignal();
      const reg = openScope();

      await reg.run(
        resolve(router, 'c', 'user', () =>
          Effect.gen(function* () {
            yield* started.trigger;
            yield* Effect.never;
          }).pipe(Effect.onInterrupt(() => interrupted.trigger)),
        ),
      );

      const fiber = Effect.runFork(go(router, 'c'));
      await started.wait();
      await tick();
      const transition = router.globals.transition;

      await Effect.runPromise(Fiber.interrupt(fiber));
      const exit = await Effect.runPromise(Fiber.await(fiber));
      await interrupted.wait();
      await tick();

      expect(Exit.isFailure(exit)).toBe(true);
      // The router skips `onError` hooks on a transition `abort()` flagged, so its own record is the witness.
      const settled = transition?.error();
      expect(adapter.isRejection(settled)).toBe(true);
      expect(settled?.type).toBe(RejectType.ABORTED);
      expect(ran).toEqual([]);
      expect(router.globals.transition ?? undefined).toBeUndefined();
      expect(router.globals.current?.name).not.toBe('c');

      await reg.close();
    });

    it('interrupts a running hook when its go is interrupted, and settles without waiting for it', async () => {
      const router = adapter.createRouter();
      const pending = pendingRef(router);
      const started = makeSignal();
      const interrupted = makeSignal();
      const reg = openScope();

      await reg.run(
        onEnter(router, { entering: 'a' }, () =>
          Effect.gen(function* () {
            yield* started.trigger;
            yield* Effect.never;
          }).pipe(Effect.onInterrupt(() => interrupted.trigger)),
        ),
      );

      const fiber = Effect.runFork(go(router, 'a'));
      await started.wait();
      await tick();

      await Effect.runPromise(Fiber.interrupt(fiber));
      await interrupted.wait();
      await tick();

      expect(router.globals.transition ?? undefined).toBeUndefined();
      expect(Effect.runSync(SubscriptionRef.get(pending))).toBeUndefined();
      expect(router.globals.current?.name).not.toBe('a');

      // The same target starts over: nothing is left pending for it to follow.
      await reg.close();
      const snapshot = await Effect.runPromise(go(router, 'a'));
      expect(snapshot.current?.name).toBe('a');
    });

    it('lets a follower restart at once when the go it followed is interrupted in an Effect hook that never settles', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      let runs = 0;
      const reg = openScope();

      await reg.run(
        onEnter(router, { entering: 'a' }, () =>
          ++runs === 1
            ? Effect.flatMap(started.trigger, () => Effect.never)
            : Effect.void,
        ),
      );

      const owner = Effect.runFork(go(router, 'a'));
      await started.wait();
      await tick();
      const follower = Effect.runPromise(go(router, 'a'));
      await tick();

      await Effect.runPromise(Fiber.interrupt(owner));

      expect((await follower).current?.name).toBe('a');
      expect(runs).toBe(2);

      await reg.close();
    });

    it('settles an older go to the same target as ignored when the newer one starts, entering the state once', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      const interrupted = makeSignal();
      let runs = 0;
      let enters = 0;
      let successes = 0;
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          ++runs === 1
            ? Effect.flatMap(started.trigger, () => Effect.never).pipe(
                Effect.onInterrupt(() => interrupted.trigger),
              )
            : Effect.void,
        ),
      );
      router.transitionService.onEnter({ entering: 'a' }, () => {
        enters += 1;
      });
      router.transitionService.onSuccess({ to: 'a' }, () => {
        successes += 1;
      });

      const older = failureOfGo(router, 'a');
      await started.wait();
      await tick();
      const newer = failureOfGo(router, 'a');

      // The older hook never finishes: its go settles because the newer navigation did.
      expect(await Promise.all([older, newer])).toEqual([undefined, undefined]);
      await interrupted.wait();
      await tick();

      expect(runs).toBe(2);
      expect(enters).toBe(1);
      expect(successes).toBe(1);
      expect(router.globals.current?.name).toBe('a');

      await reg.close();
    });

    it('starts one NOWAIT resolve fiber for two gos to the same target, and interrupts it on exit', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      let runs = 0;
      let fibers = 0;
      let interrupts = 0;
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          ++runs === 1
            ? Effect.flatMap(started.trigger, () => Effect.never)
            : Effect.void,
        ),
      );
      await reg.run(
        resolve(
          router,
          'a',
          'stream',
          () =>
            Effect.suspend(() => {
              fibers += 1;

              return Effect.never;
            }).pipe(
              Effect.onInterrupt(() =>
                Effect.sync(() => {
                  interrupts += 1;
                }),
              ),
            ),
          { policy: { async: 'NOWAIT' } },
        ),
      );

      const older = failureOfGo(router, 'a');
      await started.wait();
      await tick();
      const newer = failureOfGo(router, 'a');

      expect(await Promise.all([older, newer])).toEqual([undefined, undefined]);
      await tick();
      expect(fibers).toBe(1);
      expect(interrupts).toBe(0);

      expect(await failureOfGo(router, 'b')).toBeUndefined();
      await tick();
      expect(fibers).toBe(1);
      expect(interrupts).toBe(1);

      await reg.close();
      expect(interrupts).toBe(1);
    });

    it('interrupts a committed NOWAIT resolve when an older navigation finishes later and leaves its state', async () => {
      const router = adapter.createRouter();
      const paused = makeSignal();
      const gate = makeSignal();
      let fibers = 0;
      let interrupts = 0;
      const reg = openScope();

      await reg.run(
        resolve(
          router,
          'b',
          'stream',
          () =>
            Effect.suspend(() => {
              fibers += 1;

              return Effect.never;
            }).pipe(
              Effect.onInterrupt(() =>
                Effect.sync(() => {
                  interrupts += 1;
                }),
              ),
            ),
          { policy: { async: 'NOWAIT' } },
        ),
      );
      // A plain hook: the older navigation is not tracked while it waits here.
      router.transitionService.onBefore({ to: 'a' }, async () => {
        await Effect.runPromise(paused.trigger);
        await gate.wait();
      });

      const older = failureOfGo(router, 'a');
      await paused.wait();

      expect(await failureOfGo(router, 'b')).toBeUndefined();
      expect(router.globals.current?.name).toBe('b');
      expect(fibers).toBe(1);
      expect(interrupts).toBe(0);

      // The older navigation was built from `home`, so `b` is not among the states it exits.
      await Effect.runPromise(gate.trigger);
      expect(await older).toBeUndefined();
      await tick();

      expect(router.globals.current?.name).toBe('a');
      expect(fibers).toBe(1);
      expect(interrupts).toBe(1);

      await reg.close();
    });

    it('supersedes the older go to the same target once the newer one lands on the state it redirects to', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      let runs = 0;
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          ++runs === 1
            ? Effect.flatMap(started.trigger, () => Effect.never)
            : Effect.void,
        ),
      );
      await reg.run(
        onStart(router, { to: 'a' }, () => Effect.succeed(redirect('b'))),
      );

      const older = failureOfGo(router, 'a');
      await started.wait();
      await tick();
      const newer = Effect.runPromise(go(router, 'a'));

      expect((await newer).current?.name).toBe('b');
      expect((await older)?._tag).toBe('TransitionSuperseded');
      expect(router.globals.current?.name).toBe('b');

      await reg.close();
    });

    it('lets the older go to the same target make its own attempt when the newer one fails', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      const gate = makeSignal();
      const denied = new Denied({ message: 'not yours' });
      let runs = 0;
      let starts = 0;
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
      await reg.run(
        onStart(router, { to: 'a' }, () =>
          ++starts === 1 ? Effect.fail(denied) : Effect.void,
        ),
      );

      const older = failureOfGo(router, 'a');
      await started.wait();
      await tick();
      const newerError = await failureOfGo(router, 'a');

      expect(newerError?._tag).toBe('TransitionError');
      expect(newerError?.rejection.detail).toBe(denied);
      expect(interrupted).toBe(false);

      await Effect.runPromise(gate.trigger);

      expect(await older).toBeUndefined();
      expect(starts).toBe(2);
      expect(router.globals.current?.name).toBe('a');

      await reg.close();
    });

    it('supersedes its own navigation when a hook runs go, which then succeeds', async () => {
      const router = adapter.createRouter();
      const nested: Exit.Exit<unknown, GoError>[] = [];
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          go(router, 'b').pipe(
            Effect.onExit((exit) => Effect.sync(() => nested.push(exit))),
            Effect.exit,
            Effect.map(() => abort()),
          ),
        ),
      );

      const error = await failureOfGo(router, 'a');
      await tick();

      // `b` succeeding cancels the hook on `a`, which interrupts the nested go as it is about to return.
      expect(error?._tag).toBe('TransitionSuperseded');
      expect(nested).toHaveLength(1);
      expect(nested.every((exit) => Exit.isFailure(exit))).toBe(true);
      expect(router.globals.current?.name).toBe('b');

      await reg.close();
    });

    it('interrupts a post-settle hook whose own first step disposes the router', async () => {
      const router = adapter.createRouter();
      const interrupted = makeSignal();
      const reg = openScope();

      await reg.run(
        onSuccess(router, {}, () =>
          Effect.sync(() => router.dispose()).pipe(
            Effect.flatMap(() => Effect.never),
            Effect.onInterrupt(() => interrupted.trigger),
          ),
        ),
      );

      await router.stateService.go('a');
      await interrupted.wait();

      await reg.close();
    });

    it('wraps a Rejection of the router that carries an extra field or lacks its id', async () => {
      const forgeries = [
        Object.assign(adapter.ignored(), { tag: 'mine' }),
        Object.assign(adapter.aborted(), { tag: 'mine' }),
        Object.assign(adapter.aborted(), { $id: undefined }),
      ];

      for (const forged of forgeries) {
        const router = adapter.createRouter();
        const reg = openScope();
        await reg.run(onBefore(router, { to: 'a' }, () => Effect.fail(forged)));

        const rejection = await rejectionOfNavigation(router, 'a');
        expect(rejection).not.toBe(forged);
        expect(rejection.type).toBe(RejectType.ERROR);
        expect(rejection.detail).toMatchObject({
          message: 'An Effect failed with a transition Rejection',
          cause: forged,
        });

        const error = await failureOfGo(router, 'a');
        expect(error?._tag).toBe('TransitionError');
        expect(router.globals.current?.name).not.toBe('a');

        await reg.close();
      }
    });

    it('lets an older go to the same target follow the newer one that left onBefore first and is still running', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      const entering = makeSignal();
      const gate = makeSignal();
      const enterGate = makeSignal();
      let runs = 0;
      let enters = 0;
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          ++runs === 1
            ? Effect.flatMap(started.trigger, () =>
                Effect.promise(() => gate.wait()),
              )
            : Effect.void,
        ),
      );
      await reg.run(
        onEnter(router, { entering: 'a' }, () => {
          enters += 1;

          return Effect.flatMap(entering.trigger, () =>
            Effect.promise(() => enterGate.wait()),
          );
        }),
      );

      const older = failureOfGo(router, 'a');
      await started.wait();
      await tick();
      const newer = failureOfGo(router, 'a');
      await entering.wait();

      await Effect.runPromise(gate.trigger);
      await tick();
      await Effect.runPromise(enterGate.trigger);

      expect(await Promise.all([older, newer])).toEqual([undefined, undefined]);
      expect(enters).toBe(1);
      expect(router.globals.current?.name).toBe('a');

      await reg.close();
    });

    it('lets two gos to the same target both succeed when the older one leaves onBefore first', async () => {
      const router = adapter.createRouter();
      const first = makeSignal();
      const second = makeSignal();
      let runs = 0;
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () => {
          const gate = runs++ === 0 ? first : second;

          return Effect.promise(() => gate.wait());
        }),
      );

      const older = failureOfGo(router, 'a');
      await tick();
      const newer = failureOfGo(router, 'a');
      await tick();

      await Effect.runPromise(first.trigger);
      expect(await older).toBeUndefined();

      await Effect.runPromise(second.trigger);
      expect(await newer).toBeUndefined();
      expect(runs).toBe(2);
      expect(router.globals.current?.name).toBe('a');

      await reg.close();
    });

    it('supersedes an older go to a different target paused in an Effect onBefore once the newer one succeeds', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      const interrupted = makeSignal();
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          Effect.flatMap(started.trigger, () => Effect.never).pipe(
            Effect.onInterrupt(() => interrupted.trigger),
          ),
        ),
      );

      const older = failureOfGo(router, 'a');
      await started.wait();
      await tick();
      const newer = failureOfGo(router, 'b');

      expect(await newer).toBeUndefined();
      expect((await older)?._tag).toBe('TransitionSuperseded');
      await interrupted.wait();
      expect(router.globals.current?.name).toBe('b');

      await reg.close();
    });

    it('runs an effectResolve declared in the state table once declaredResolves is registered', async () => {
      const calls: string[] = [];

      const router = adapter.createRouter([
        {
          name: 'inbox',
          url: '/inbox',
          resolve: [
            effectResolve('messages', (transition) =>
              Effect.sync(() => {
                calls.push(transition.to().name ?? '');

                return ['one', 'two'];
              }),
            ),
            effectResolve(
              'first',
              (_transition, injector) =>
                Effect.sync(() => injector.get<string[]>('messages')[0]),
              { deps: ['messages'], policy: { when: 'EAGER' } },
            ),
          ],
        },
      ]);

      const seen: unknown[] = [];

      router.transitionService.onSuccess({}, (transition) => {
        // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
        const injector = (transition as ResolveTransition).injector();
        seen.push(injector.get('first'));
      });

      const unbound = await failureOfGo(router, 'inbox');
      expect(unbound?._tag).toBe('TransitionError');
      expect(unbound?.message).toContain('declaredResolves(router)');
      expect(unbound?.message).toContain("effectResolve('");
      expect(calls).toEqual([]);

      const reg = openScope();
      await reg.run(declaredResolves(router));

      await Effect.runPromise(go(router, 'inbox'));
      expect(calls).toEqual(['inbox']);
      expect(seen).toEqual(['one']);

      await Effect.runPromise(go(router, 'home'));
      await reg.close();

      const closed = await failureOfGo(router, 'inbox');
      expect(closed?.message).toContain('declaredResolves(router)');
    });

    it('fails a declared resolve with its value, cancels it like a registered one, and lets the latest registration bind', async () => {
      const denied = new Denied({ message: 'declared' });
      const started = makeSignal();
      const interrupted = makeSignal();
      const ran: string[] = [];

      const router = adapter.createRouter([
        {
          name: 'fails',
          url: '/fails',
          resolve: [effectResolve('data', () => Effect.fail(denied))],
        },
        {
          name: 'slow',
          url: '/slow',
          resolve: [
            effectResolve(
              'data',
              () =>
                Effect.gen(function* () {
                  yield* started.trigger;
                  yield* Effect.never;
                }).pipe(Effect.onInterrupt(() => interrupted.trigger)),
              { policy: { async: 'WAIT' } },
            ),
            {
              token: 'dependent',
              deps: ['data'],
              resolveFn: () => ran.push('dependent'),
            },
          ],
        },
      ]);

      const first = openScope();
      const second = openScope();
      await first.run(declaredResolves(router));
      await second.run(declaredResolves(router));

      const failed = await failureOfGo(router, 'fails');
      expect(failed?._tag).toBe('TransitionError');
      expect(failed?.rejection.detail).toBe(denied);
      expect(Cause.squash(causeOf(denied)!)).toBe(denied);

      const fiber = Effect.runFork(go(router, 'slow'));
      await started.wait();
      await tick();

      // Closing the registration that bound the resolve cancels it; the earlier one stays for later transitions.
      await second.close();
      await interrupted.wait();
      const exit = await Effect.runPromise(Fiber.await(fiber));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(ran).toEqual([]);

      const again = await failureOfGo(router, 'fails');
      expect(again?.rejection.detail).toBe(denied);

      await first.close();
    });
  });
}

describe('declaredResolves on ui-router-runtime', () => {
  it('fails at registration without resolvesPlugin', async () => {
    const router = new RuntimeRouter();
    routers.push(router);
    const scope = openScope();

    const exit = await Effect.runPromiseExit(
      Effect.provideService(
        declaredResolves(router),
        Scope.Scope,
        Effect.runSync(Scope.make()),
      ),
    );

    expect(Exit.isFailure(exit)).toBe(true);

    if (Exit.isFailure(exit)) {
      expect(Cause.squash(exit.cause)).toMatchObject({
        message: expect.stringContaining('resolvesPlugin'),
      });
    }

    await scope.close();
  });
});
