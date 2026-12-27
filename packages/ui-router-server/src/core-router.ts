import { servicesPlugin, UIRouter } from '@uirouter/core';

import { serverLocationPlugin } from './location.ts';

/**
 * A `@uirouter/core` router with its services and a server location, and no
 * states: what `createHeadlessRouter` and the simulate strategy ready.
 *
 * @internal
 */
export const createCoreRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(serverLocationPlugin);

  return router;
};
