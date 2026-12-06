// Type-only core import: the root entry reaches this through router-pool.ts, and matcher-only configs must never load @uirouter/core.
import type { UIRouter } from '@uirouter/core';

/**
 * Restores the globals the UIRouter constructor leaves and deactivates every
 * view, so the next transition starts from the root as a fresh load does: no
 * state is retained, and no resolve or view carries over from where the
 * router stood.
 *
 * A page loop calls it before each path's `settle`. Without it, a path that
 * changes only a `dynamic` param of the state the router stands on keeps that
 * state's resolves.
 *
 * @param router - a router with no transition in flight
 *
 * @example
 * ```ts
 * import type { UIRouter } from '@uirouter/core';
 * import { resetRouter, settle } from 'ui-router-server/ssr';
 *
 * declare const router: UIRouter;
 * declare const pages: Map<string, string>;
 * declare function render(router: UIRouter): string;
 *
 * for (const path of ['/sheet/7A', '/sheet/7B']) {
 *   resetRouter(router);
 *   await settle(router, path);
 *   pages.set(path, render(router));
 * }
 * ```
 */
export const resetRouter = (router: UIRouter): void => {
  const { globals, stateRegistry, viewService } = router;
  globals.transitionHistory.clear();
  globals.successfulTransitions.clear();
  globals.$current = stateRegistry.root();
  globals.current = globals.$current.self;

  for (const key of Object.keys(globals.params)) delete globals.params[key];

  // `_pluginapi` is core's `@internal` API; a copy, as deactivating splices the live list.
  for (const config of [...viewService._pluginapi._activeViewConfigs()])
    viewService.deactivateViewConfig(config);
  viewService.sync();
};
