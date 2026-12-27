import type { UIRouter as CoreRouter } from '@uirouter/core';
import {
  UIRouter as FloorRouter,
  memoryLocationPlugin as floorMemoryLocationPlugin,
  servicesPlugin as floorServicesPlugin,
} from '@uirouter/core-floor';
import { Effect } from 'effect';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import type { GoError, RouteSnapshot } from '../index.js';
import { createTestRouter } from './test-utils.js';

function createFloorRouter(): FloorRouter {
  const router = new FloorRouter();
  router.plugin(floorServicesPlugin);
  router.plugin(floorMemoryLocationPlugin);

  return router;
}

function createRuntimeRouter(): RuntimeRouter {
  const router = new RuntimeRouter();
  router.plugin(memoryLocationPlugin);
  router.plugin(urlRulesPlugin);

  return router;
}

function createResolvesRouter(): RuntimeRouter {
  const router = createRuntimeRouter();
  router.plugin(resolvesPlugin);

  return router;
}

/** Every router setup `go` runs on. */
export const harnesses = [
  { name: '@uirouter/core', create: () => createTestRouter() },
  { name: 'the @uirouter/core floor', create: createFloorRouter },
  { name: 'ui-router-runtime', create: createRuntimeRouter },
  {
    name: 'ui-router-runtime with resolvesPlugin',
    create: createResolvesRouter,
  },
];

/** For a test that runs many cases: a loaded CI runner can take ten times as long as a free machine. */
export const CPU_BOUND_TIMEOUT = 60_000;

export type Harness = (typeof harnesses)[number];

export type AnyRouter = ReturnType<Harness['create']>;

/** The router with core's types, which a union of routers can't call. */
export const asCore = (router: AnyRouter): CoreRouter =>
  // SAFETY: the specs use only what every one of these routers has.
  router as CoreRouter;

/** What an app sees of a `go`: the state it succeeded at, or its error's tag. */
export const described = (effect: Effect.Effect<RouteSnapshot, GoError>) =>
  Effect.match(effect, {
    onSuccess: (route) => `success at ${route.current?.name}`,
    onFailure: (error) => error._tag,
  });

export const report = (effect: Effect.Effect<RouteSnapshot, GoError>) =>
  Effect.runPromise(described(effect));

export function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((settle) => (resolve = settle));

  return { promise, resolve };
}

export async function microtasks(count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) await Promise.resolve();
}

const HOOKS = [
  'onCreate',
  'onBefore',
  'onStart',
  'onExit',
  'onRetain',
  'onEnter',
  'onFinish',
  'onSuccess',
  'onError',
] as const;

/**
 * Readies `router`, at `home`, for many cases, as building one costs as much as
 * a case. The function returned drops the hooks a case added and goes back to
 * `home`; call it once every transition of the case has settled.
 */
export function reusable(router: AnyRouter): () => Promise<void> {
  const { stateService, transitionService } = asCore(router);

  const added = () =>
    HOOKS.flatMap((name) => [...transitionService.getHooks(name)]);

  const kept = new Set(added());

  return async () => {
    for (const hook of added()) if (!kept.has(hook)) hook.deregister();

    await stateService.go('home', { p: 0 });
  };
}
