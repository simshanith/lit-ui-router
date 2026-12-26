// What a spec that builds core routers itself imports in place of @uirouter/core, once spec-on-runtime.ts swaps it: a ui-router-runtime router with every plugin a server mount can use.
import type { UIRouterPlugin } from 'ui-router-runtime';

import { createRuntimeRouter } from './router-kind.ts';

export { Rejection, RejectType } from 'ui-router-runtime';

export { Resolvable } from 'ui-router-runtime/resolves';

/** `new UIRouter()` hands back a runtime router, its plugins installed. */
export function UIRouter(): ReturnType<typeof createRuntimeRouter> {
  return createRuntimeRouter();
}

/** The runtime's plugins stand in for core's services; a declaration, as `plugin()` calls it with `new`. */
export function servicesPlugin(): UIRouterPlugin {
  return { name: 'services', dispose: () => {} };
}
