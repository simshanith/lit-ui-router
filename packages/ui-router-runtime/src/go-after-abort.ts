/**
 * The go-after-abort plugin: a navigation to the target of an aborted
 * transition starts at once. Without it, as on core, the router ignores one
 * until the hook the aborted transition is running settles.
 *
 * @module go-after-abort
 */

import type { UIRouter, UIRouterPlugin } from './router.ts';

/**
 * Lets a navigation start while an aborted transition to the same state and
 * params is still running a hook. The hooks of the two then overlap: the
 * aborted one's `onExit` hooks may have run already and run again, and what
 * its `onEnter` did stays done.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { goAfterAbortPlugin } from 'ui-router-runtime/go-after-abort';
 *
 * const router = new UIRouter();
 * router.plugin(goAfterAbortPlugin);
 * router.stateRegistry.register({ name: 'report' });
 *
 * router.stateService.go('report').transition?.abort();
 * await router.stateService.go('report');
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function goAfterAbortPlugin(router: UIRouter): UIRouterPlugin {
  router._goAfterAbort = true;

  return { name: 'runtime.goAfterAbort' };
}
