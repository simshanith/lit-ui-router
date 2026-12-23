import { servicesPlugin, UIRouter } from '@uirouter/core';

import { navigationLocationPlugin } from '../index.js';
import { locationRollbackPlugin } from '../rollback.js';
import { describePrecommit } from './precommit-specs.js';

describePrecommit({
  name: 'precommit in a real browser',
  router(options, baseHref) {
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.urlService.config.baseHref = () => baseHref;
    router.plugin(navigationLocationPlugin, options);

    return router;
  },
  rollback: (router) => void router.plugin(locationRollbackPlugin),
  rollsBack: false,
  sameUrlTakeover: false,
});
