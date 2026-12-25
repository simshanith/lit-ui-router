import { afterEach, describe, expect, it } from 'vitest';
import { Deferred, Effect, Exit, Scope } from 'effect';
import {
  UIRouter as CoreRouter,
  memoryLocationPlugin as coreMemoryLocationPlugin,
  servicesPlugin as coreServicesPlugin,
} from '@uirouter/core';
import {
  UIRouter as FloorRouter,
  memoryLocationPlugin as floorMemoryLocationPlugin,
  servicesPlugin as floorServicesPlugin,
} from '@uirouter/core-floor';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { memoryLocationPlugin as runtimeMemoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin as runtimeUrlRulesPlugin } from 'ui-router-runtime/url-rules';

import {
  go,
  type GoRouter,
  type HookRouter,
  onBefore,
  onStart,
  redirect,
  resolve,
  type ResolveRouter,
  type ResolveTransition,
} from '../index.js';
import { tick } from './test-utils.js';

type TestRouter = HookRouter & GoRouter & { dispose(): void };

const stateNames = ['home', 'a', 'b'] as const;

const routers: TestRouter[] = [];

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

function coreRouter(): CoreRouter {
  const router = new CoreRouter();
  router.plugin(coreServicesPlugin);
  router.plugin(coreMemoryLocationPlugin);
  router.stateService.defaultErrorHandler(() => {});
  stateNames.forEach((name) =>
    router.stateRegistry.register({ name, url: `/${name}` }),
  );
  routers.push(router);

  return router;
}

function floorRouter(): FloorRouter {
  const router = new FloorRouter();
  router.plugin(floorServicesPlugin);
  router.plugin(floorMemoryLocationPlugin);
  router.stateService.defaultErrorHandler(() => {});
  stateNames.forEach((name) =>
    router.stateRegistry.register({ name, url: `/${name}` }),
  );
  routers.push(router);

  return router;
}

function runtimeRouter(withResolves: boolean): RuntimeRouter {
  const router = new RuntimeRouter();
  router.plugin(runtimeMemoryLocationPlugin);
  router.plugin(runtimeUrlRulesPlugin);

  if (withResolves) router.plugin(resolvesPlugin);

  router.stateService.defaultErrorHandler(() => {});
  stateNames.forEach((name) =>
    router.stateRegistry.register({ name, url: `/${name}` }),
  );
  routers.push(router);

  return router;
}

const hookRouters: readonly (readonly [string, () => TestRouter])[] = [
  ['@uirouter/core', coreRouter],
  ['@uirouter/core peer floor', floorRouter],
  ['ui-router-runtime with resolvesPlugin', () => runtimeRouter(true)],
  ['ui-router-runtime without resolvesPlugin', () => runtimeRouter(false)],
];

const resolveRouters: readonly (readonly [
  string,
  () => TestRouter & ResolveRouter,
])[] = [
  ['@uirouter/core', coreRouter],
  ['@uirouter/core peer floor', floorRouter],
  ['ui-router-runtime with resolvesPlugin', () => runtimeRouter(true)],
];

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

/** How a `go` ended: the state it settled on, or the tag of what it failed with. */
const outcomeOfGo = (router: TestRouter, to: string): Promise<string> =>
  Effect.runPromise(
    go(router, to).pipe(
      Effect.match({
        onFailure: (error) => error._tag,
        onSuccess: (snapshot) => `at ${snapshot.current?.name}`,
      }),
    ),
  );

type Settling = 'throws' | 'aborts' | 'redirects';

const settlings: readonly (readonly [Settling, string])[] = [
  ['throws', 'TransitionError'],
  ['aborts', 'TransitionAborted'],
  ['redirects', 'at b'],
];

/** An `onStart` hook that settles the first transition reaching it, synchronously; returns the count of its runs. */
async function settleOnStart(
  router: TestRouter,
  settling: Settling,
  register: (effect: Effect.Effect<void, never, Scope.Scope>) => Promise<void>,
): Promise<() => number> {
  let starts = 0;

  if (settling === 'redirects') {
    // The structural plain hook has no redirect to return; an Effect that is already done settles as synchronously.
    await register(
      onStart(router, { to: 'a' }, () => {
        starts += 1;

        return Effect.succeed(redirect('b'));
      }),
    );
  } else {
    router.transitionService.onStart({ to: 'a' }, () => {
      starts += 1;

      if (starts > 1) return undefined;

      if (settling === 'throws') throw new Error('denied');

      return false;
    });
  }

  return () => starts;
}

for (const [name, createRouter] of hookRouters) {
  describe(`two gos to the same target, the older in an Effect onBefore (${name})`, () => {
    for (const [settling, expected] of settlings) {
      it.each([0, 3, 4, 40])(
        `gives both the newer one's outcome when its onStart ${settling}, with %i more onBefore hooks queued`,
        async (extraHooks) => {
          const router = createRouter();
          const started = makeSignal();
          let runs = 0;
          let enters = 0;
          const reg = openScope();

          await reg.run(
            onBefore(router, { to: 'a' }, () =>
              ++runs === 1
                ? Effect.flatMap(started.trigger, () => Effect.never)
                : Effect.void,
            ),
          );

          for (let index = 0; index < extraHooks; index += 1) {
            router.transitionService.onBefore({ to: 'a' }, () => undefined, {
              priority: -1,
            });
          }

          const starts = await settleOnStart(router, settling, reg.run);
          router.transitionService.onEnter({ entering: 'a' }, () => {
            enters += 1;
          });

          const older = outcomeOfGo(router, 'a');
          await started.wait();
          await tick();
          const newer = outcomeOfGo(router, 'a');

          expect(await Promise.all([older, newer])).toEqual([
            expected,
            expected,
          ]);
          expect(starts()).toBe(1);
          expect(enters).toBe(0);

          await reg.close();
        },
      );
    }
  });
}

type Reading = 'swallows' | 'propagates' | 'prefetches';

for (const [name, createRouter] of resolveRouters) {
  describe(`two gos to the same target, the older reading an Effect resolve in a plain onBefore (${name})`, () => {
    it.each<Reading>(['swallows', 'propagates', 'prefetches'])(
      'fails the older go with the newer one when its hook %s what getAsync rejects with',
      async (reading) => {
        const router = createRouter();
        const started = makeSignal();
        const busy = makeSignal();
        let resolves = 0;
        let hooks = 0;
        let enters = 0;
        const reg = openScope();

        await reg.run(
          resolve(
            router,
            'a',
            'user',
            () =>
              ++resolves === 1
                ? Effect.flatMap(started.trigger, () => Effect.never)
                : Effect.succeed('user'),
            { policy: { when: 'EAGER' } },
          ),
        );

        router.transitionService.onBefore({ to: 'a' }, (transition) => {
          const first = ++hooks === 1;

          // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
          const user = (transition as ResolveTransition)
            .injector()
            .getAsync('user');

          if (reading === 'propagates') return user.then(() => undefined);

          const swallowed = user.then(
            () => undefined,
            () => undefined,
          );

          if (reading === 'swallows') return swallowed;

          // The prefetch is not awaited; the older hook is busy with something else.
          return first ? busy.wait() : undefined;
        });

        let began = 0;
        // Ahead of the router's own eager-resolve hook, so it sees every transition that starts.
        router.transitionService.onStart(
          { to: 'a' },
          () => {
            began += 1;
          },
          { priority: 10_000 },
        );
        const starts = await settleOnStart(router, 'throws', reg.run);
        router.transitionService.onEnter({ entering: 'a' }, () => {
          enters += 1;
        });

        const older = outcomeOfGo(router, 'a');
        await started.wait();
        await tick();
        const newer = outcomeOfGo(router, 'a');

        expect(await newer).toBe('TransitionError');
        await Effect.runPromise(busy.trigger);

        expect(await older).toBe('TransitionError');
        // A hook still busy when the newer navigation settles lets the older one start; its cancelled resolve stops it there.
        expect(began).toBe(reading === 'prefetches' ? 2 : 1);
        expect(starts()).toBe(1);
        expect(enters).toBe(0);
        expect(router.globals.current?.name).not.toBe('a');

        await reg.close();
      },
    );
  });
}
