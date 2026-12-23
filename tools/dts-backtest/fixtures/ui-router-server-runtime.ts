import { UIRouter as CoreRouter } from '@uirouter/core';
import { UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { createServerRouter, type ServerRouter } from 'ui-router-server';
import {
  installServerLocation,
  type ServerLocationRouter,
} from 'ui-router-server/location';
import {
  createSimulateStrategy,
  type SimulateRouter,
  type SimulateStrategy,
} from 'ui-router-server/strategies/simulate-runtime';

// The simulate strategy on the caller's routers: the runtime's, or core's.
const createRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin, { html5Mode: true });
  router.plugin(urlRulesPlugin);

  return router;
};

export const setupRouter: SimulateRouter = createRouter();

export const onCore: SimulateStrategy = createSimulateStrategy(
  () => new CoreRouter(),
);

export const server: ServerRouter = createServerRouter({
  mounts: {
    '/': { routes: [{ name: 'home', url: '' }], strategy: 'simulate' },
  },
  simulate: () =>
    Promise.resolve({ simulateStrategy: createSimulateStrategy(createRouter) }),
});

// installServerLocation returns either router at the type it went in as.
export const located: UIRouter = installServerLocation(createRouter(), {
  url: '/contacts',
});

export const locatedRouter: ServerLocationRouter = located;
