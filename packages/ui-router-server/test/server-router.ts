// The root createServerRouter with the simulate loader supplied, so 'simulate' mounts build as they do in an app.
import { createServerRouter as createRouter } from '../src/index.ts';
import type { SimulateLoader } from '../src/index.ts';

export const simulate: SimulateLoader = () =>
  import('../src/strategies-simulate.ts');

export const createServerRouter: typeof createRouter = (config) =>
  createRouter({ simulate, ...config });
