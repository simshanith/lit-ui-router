import { describe } from 'vitest';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';

import type { UIRouterLit as CoreRouter } from '../core.js';
import type { SrefStatusController as CoreController } from '../sref-status-controller.js';
import { SrefStatusController, UIRouterLit } from '../runtime.js';
import { describeConnectedHost } from './sref-status-connected-host.js';

// SAFETY: the same class under its runtime types
// oxlint-disable-next-line anti-slop/no-chained-type-assertions -- each entry types it on its own router
const Controller = SrefStatusController as unknown as typeof CoreController;

describe('SrefStatusController from lit-ui-router/runtime', () => {
  describeConnectedHost({
    createRouter: () => {
      const router = new UIRouterLit();
      router.plugin(memoryLocationPlugin);
      router.plugin(resolvesPlugin);

      // SAFETY: the suite drives either engine's router through the same structural surface
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime router shares no nominal type with core's
      return router as unknown as CoreRouter;
    },
    SrefStatusController: Controller,
  });
});
