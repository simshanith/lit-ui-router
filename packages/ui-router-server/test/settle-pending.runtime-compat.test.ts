import { registerHooks } from 'node:module';

import type { UIRouter as CoreRouter } from '@uirouter/core';
import {
  memoryLocationPlugin,
  resolvesPlugin,
  UIRouter,
  viewsPlugin,
} from 'ui-router-runtime/compat';

import {
  loadStickyPlugin,
  runSettlePendingCases,
  STICKY_STATES,
} from './settle-pending-cases.ts';

// The alias the runtime's README gives a bundler, for the plugin's own import.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === '@uirouter/core' && context.parentURL === STICKY_STATES
      ? nextResolve('ui-router-runtime/compat', {
          ...context,
          parentURL: import.meta.url,
        })
      : nextResolve(specifier, context),
});

runSettlePendingCases(
  'ui-router-runtime/compat',
  () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });
    router.plugin(resolvesPlugin);
    router.plugin(viewsPlugin);

    // SAFETY: the cases call only members both routers have.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
    return router as unknown as CoreRouter;
  },
  await loadStickyPlugin(),
);
