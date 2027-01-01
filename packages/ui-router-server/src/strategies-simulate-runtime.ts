/**
 * The 'simulate' strategy on `ui-router-runtime`:
 * {@link strategies/simulate!simulateStrategy | `ui-router-server/strategies/simulate`}'s
 * `simulateStrategy`, on a new runtime router for each request, and no
 * `@uirouter/core` in the bundle. It installs the plugins that a mount's config
 * and routes need, and `onInvalidPlugin`. `setup` can add others, such as
 * `tracePlugin`. A mount's config is the same for both; only the loader's
 * `import()` names another entry. To choose the plugins, build the router yourself with
 * {@link strategies/simulate-router!createSimulateStrategy | `createSimulateStrategy`}.
 *
 * It imports `ui-router-runtime`, an optional peer: without it installed, the
 * loader's import fails and every 'simulate' mount rejects with Node's
 * `ERR_MODULE_NOT_FOUND`.
 *
 * Experimental: names and shape may change.
 *
 * @example
 * ```ts
 * import { createServerRouter } from 'ui-router-server';
 *
 * const router = createServerRouter({
 *   mounts: {
 *     '/': { routes: [{ name: 'home', url: '' }], strategy: 'simulate' },
 *   },
 *   simulate: () => import('ui-router-server/strategies/simulate-runtime'),
 * });
 * ```
 *
 * @module strategies/simulate-runtime
 */

import { UIRouter } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { withPlugins } from 'ui-router-runtime/installed';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { onInvalidPlugin } from 'ui-router-runtime/on-invalid';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';

import { asGlobs } from './criterion-globs.ts';
import { withDeclaredFields } from './declared-fields.ts';
import type { HeadlessRouter } from './headless-router.ts';
import { mountFailure } from './mount-failure.ts';
import { simulateStrategyBrand } from './server-router.ts';
import type { SimulateStrategy } from './server-router.ts';
import { createSimulateTier } from './simulate-tier.ts';

export type { SimulateStrategy } from './server-router.ts';

// What a mount's config and routes need, and onInvalid(); core's router also has trace and urlRouter.
const createRuntimeRouter = (): HeadlessRouter =>
  withDeclaredFields(
    withPlugins(
      new UIRouter(),
      urlRulesPlugin,
      [memoryLocationPlugin, { html5Mode: true }],
      // Its decorator() applies a trailingSlash policy, and urlPattern's matchers.
      viewsPlugin,
      customUrlMatchersPlugin,
      // A route may be an app's own state, resolve and lazyLoad included.
      resolvesPlugin,
      lazyLoadPlugin,
      onInvalidPlugin,
    ),
  );

/**
 * The strategy `createServerRouter`'s `simulate` loader imports, on
 * `ui-router-runtime`. Experimental: names and shape may change.
 *
 * Each request gets a new router, which no other request uses.
 *
 * A mount whose router fails to build, such as one whose route has a function
 * default on a param outside its url or whose `setup` throws, rejects its
 * requests with an error naming the mount and carrying the cause; other mounts
 * keep serving. A request whose `setup` hook, or a function in its criteria,
 * throws or rejects is rejected with that error. On
 * `ui-router-server/strategies/simulate` each of these answers the shell, which
 * would skip a guard without a word. A failed resolve, a hook that returns
 * `false` and a hook that outlasts the settle timeout answer the shell on both.
 */
export const simulateStrategy: SimulateStrategy = {
  [simulateStrategyBrand]: true,
  createSimulateTier: () =>
    createSimulateTier(
      createRuntimeRouter,
      mountFailure('ui-router-server/strategies/simulate-runtime'),
      asGlobs,
    ),
};
