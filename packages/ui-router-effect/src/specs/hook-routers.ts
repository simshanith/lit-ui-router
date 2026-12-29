import { afterEach } from 'vitest';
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
  type ResolveRouter,
} from '../index.js';

export type TestRouter = HookRouter &
  GoRouter & {
    dispose(): void;
    readonly stateRegistry: {
      register(state: {
        name: string;
        abstract?: boolean;
        url?: string;
        params?: Record<string, { value: unknown }>;
      }): void;
    };
  };

const stateNames = ['home', 'a', 'b', 'login'] as const;

const routers: TestRouter[] = [];

const reports = new WeakMap<TestRouter, number>();

function report(router: TestRouter): void {
  reports.set(router, (reports.get(router) ?? 0) + 1);
}

/** How many errors `router` handed its default error handler, which these routers keep off the console. */
export const reportsOf = (router: TestRouter): number =>
  reports.get(router) ?? 0;

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

function coreRouter(): CoreRouter {
  const router = new CoreRouter();
  router.plugin(coreServicesPlugin);
  router.plugin(coreMemoryLocationPlugin);
  router.stateService.defaultErrorHandler(() => report(router));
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
  router.stateService.defaultErrorHandler(() => report(router));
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

  router.stateService.defaultErrorHandler(() => report(router));
  stateNames.forEach((name) =>
    router.stateRegistry.register({ name, url: `/${name}` }),
  );
  routers.push(router);

  return router;
}

/** A `ui-router-runtime` router, and the late install of its `resolvesPlugin`. */
export function lateResolvesRouter() {
  const router = runtimeRouter(false);

  return {
    router,
    installResolves: () => {
      router.plugin(resolvesPlugin);
    },
  };
}

/** Every router setup the hooks run on. */
export const hookRouters: readonly (readonly [string, () => TestRouter])[] = [
  ['@uirouter/core', coreRouter],
  ['@uirouter/core peer floor', floorRouter],
  ['ui-router-runtime with resolvesPlugin', () => runtimeRouter(true)],
  ['ui-router-runtime without resolvesPlugin', () => runtimeRouter(false)],
];

/** The setups with resolves. */
export const resolveRouters: readonly (readonly [
  string,
  () => TestRouter & ResolveRouter,
])[] = [
  ['@uirouter/core', coreRouter],
  ['@uirouter/core peer floor', floorRouter],
  ['ui-router-runtime with resolvesPlugin', () => runtimeRouter(true)],
];

export function openScope() {
  const scope = Effect.runSync(Scope.make());

  return {
    scope,
    run: <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) =>
      Effect.runPromise(Effect.provideService(effect, Scope.Scope, scope)),
    close: () => Effect.runPromise(Scope.close(scope, Exit.void)),
  };
}

export function makeSignal() {
  const deferred = Effect.runSync(Deferred.make<void>());

  return {
    trigger: Deferred.succeed(deferred, undefined).pipe(Effect.asVoid),
    wait: () => Effect.runPromise(Deferred.await(deferred)),
  };
}

/** How a `go` ended: the state it settled on, or the tag of what it failed with. */
export const outcomeOfGo = (router: TestRouter, to: string): Promise<string> =>
  Effect.runPromise(
    go(router, to).pipe(
      Effect.match({
        onFailure: (error) => error._tag,
        onSuccess: (snapshot) => `at ${snapshot.current?.name}`,
      }),
    ),
  );

/** How the router's own promise ended: `'resolved'`, or the type of the rejection it rejected with. */
export async function outcomeOfPlainGo(
  router: TestRouter,
  to: string,
): Promise<string | number | undefined> {
  try {
    await router.stateService.go(to);

    return 'resolved';
  } catch (error) {
    // SAFETY: the router rejects its promise with its own `Rejection`, which carries a `type`.
    return (error as { type?: number }).type;
  }
}
