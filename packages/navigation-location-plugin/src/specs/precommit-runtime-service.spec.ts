import type { UIRouter as CoreUIRouter } from '@uirouter/core';
import { UIRouter } from 'ui-router-runtime';
import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from 'ui-router-runtime/location/navigation';
import { navigationPrecommit } from 'ui-router-runtime/location/navigation-precommit';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { describePrecommit } from './precommit-specs.js';

// The same specs against ui-router-runtime's own navigation location, whose precommit option this package's is the model for (#2976).

describePrecommit({
  name: "precommit on ui-router-runtime's navigation location",
  router(options, baseHref) {
    const router = new UIRouter();
    router.plugin(urlRulesPlugin);
    const { precommit, ...shared } = options;

    router.plugin(navigationLocationPlugin, {
      // SAFETY: the specs pass only options both services share; their callbacks read what both cores' transitions have.
      ...(shared as NavigationLocationPluginOptions),
      // The plugin's boolean is this function on the runtime.
      precommit: precommit ? navigationPrecommit : undefined,
      baseHref,
    });

    // SAFETY: the specs read only what both cores' routers share.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime's router and core's are unrelated classes, so no single assertion reaches one from the other
    return router as unknown as CoreUIRouter;
  },
  // The service traverses back itself.
  rollsBack: true,
});
