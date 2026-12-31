import {
  UIRouter as CoreRouter,
  UIRouterPluginBase as CorePluginBase,
  type UIRouterPlugin as CorePlugin,
} from '@uirouter/core';
import { UIRouter, type UIRouterPlugin } from 'ui-router-runtime';
import { createHeadlessRouter } from 'ui-router-server/headless';
import { installServerLocation } from 'ui-router-server/location';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

// A plugin class of either router's, whose dispose requires its own router, stands in for the compiler's.
class OnCore extends CorePluginBase {
  name = 'on-core';

  constructor(readonly router: CoreRouter) {
    super();
  }
}

const onCore = { plugin: (router: CoreRouter) => new OnCore(router) };

export const headlessOnCore: CoreRouter = createHeadlessRouter([], undefined, {
  urlPattern: onCore,
});

export const locatedOnCore: CoreRouter = installServerLocation(
  new CoreRouter(),
  { urlPattern: onCore },
);

class OnRuntime implements UIRouterPlugin {
  name = 'on-runtime';

  constructor(readonly router: UIRouter) {}

  dispose(router: UIRouter): void {
    router.dispose(this);
  }
}

export const locatedOnRuntime: UIRouter = installServerLocation(
  new UIRouter(),
  { urlPattern: { plugin: (router: UIRouter) => new OnRuntime(router) } },
);

// The compiler's own plugin is still one of core's, and its dispose takes the router.
const core = new CoreRouter();

export const installed: CorePlugin = core.plugin(urlPatternCompiler.plugin);

export const made: CorePlugin = urlPatternCompiler.plugin(core);

urlPatternCompiler.plugin(core).dispose(core);
