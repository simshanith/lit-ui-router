import {
  createServerRouter,
  type ServerRouter,
  type SimulateLoader,
} from 'ui-router-server';
import {
  simulateStrategy,
  type SimulateStrategy,
} from 'ui-router-server/strategies/simulate-runtime';

import type { Same } from '../same.js';

// The simulate strategy on the runtime, with no @uirouter/core: the entry itself is what the loader resolves to.
export const strategy: Same<typeof simulateStrategy, SimulateStrategy> = true;

const simulate: SimulateLoader = () =>
  import('ui-router-server/strategies/simulate-runtime');

export const server: ServerRouter = createServerRouter({
  mounts: {
    '/': { routes: [{ name: 'home', url: '' }], strategy: 'simulate' },
  },
  simulate,
});
