/**
 * The 'simulate' strategy: each 'simulate' mount replays a path through
 * headless `@uirouter/core` routers, pooled unless the mount has a `setup`.
 * `createServerRouter` loads it through its `simulate` option, at construction
 * when a mount is 'simulate', so only a config that passes the loader bundles
 * `@uirouter/core`.
 *
 * @example
 * ```ts
 * import { createServerRouter } from 'ui-router-server';
 *
 * const router = createServerRouter({
 *   mounts: {
 *     '/': { routes: [{ name: 'home', url: '' }], strategy: 'simulate' },
 *   },
 *   simulate: () => import('ui-router-server/strategies/simulate'),
 * });
 * ```
 *
 * @module strategies/simulate
 */

import { createCoreRouter } from './core-router.ts';
import { simulateStrategyBrand } from './server-router.ts';
import type { SimulateStrategy } from './server-router.ts';
import { createSimulateTier } from './simulate-tier.ts';

export type { SimulateStrategy } from './server-router.ts';

/** The strategy `createServerRouter`'s `simulate` loader imports. */
export const simulateStrategy: SimulateStrategy = {
  [simulateStrategyBrand]: true,
  createSimulateTier: () => createSimulateTier(createCoreRouter),
};
