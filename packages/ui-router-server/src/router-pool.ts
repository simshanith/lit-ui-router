/**
 * The headless routers of one simulate mount, built ahead by prewarm or on
 * demand. Each serves one request and is never given back: a hook or a
 * route's function can hold its router past the request.
 */

import type { HeadlessRouter } from './headless-router.ts';
import { POOL_MAX_IDLE } from './server-router.ts';

/**
 * A checked-out router, which one request owns for good.
 *
 * @internal
 */
export interface PooledRouter {
  /** The headless router. */
  readonly router: HeadlessRouter;
  /**
   * Resolves once the next transition settles: true on success, false on a
   * real failure. Redirected rejections hand off to their successor.
   */
  nextSettled(): Promise<boolean>;
}

/**
 * One mount's unused routers.
 *
 * @internal
 */
export interface RouterPool {
  /** A router built ahead, or a new one from `build` when none is left. */
  checkOut(build: () => HeadlessRouter): PooledRouter;
  /** Builds ahead until `count` (at most the cap) routers wait; a throwing `build` stops it. */
  warm(build: () => HeadlessRouter, count: number): void;
}

const pooledRouter = (router: HeadlessRouter): PooledRouter => {
  let settle: ((succeeded: boolean) => void) | null = null;

  router.transitionService.onSuccess({}, () => settle?.(true));
  router.transitionService.onError({}, (transition) => {
    if (!transition.error()?.redirected) settle?.(false);
  });

  return {
    router,
    nextSettled: () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  };
};

/**
 * A mount's unused routers, none until the first warm.
 *
 * @internal
 */
export function createRouterPool(): RouterPool {
  const unused: PooledRouter[] = [];

  return {
    checkOut: (build) => unused.pop() ?? pooledRouter(build()),
    warm(build, count) {
      while (unused.length < Math.min(count, POOL_MAX_IDLE))
        unused.push(pooledRouter(build()));
    },
  };
}
