// The root createServerRouter with the current router kind's simulate loader supplied, so 'simulate' mounts build as they do in an app.
import { createServerRouter as createRouter } from '../src/index.ts';
import type { SimulateLoader } from '../src/index.ts';
import { createRuntimeServerRouter, routerKind } from './router-kind.ts';

export const simulate: SimulateLoader = async () => {
  if (routerKind() === '@uirouter/core')
    return import('../src/strategies-simulate.ts');

  const { createSimulateStrategy } =
    await import('../src/strategies-simulate-runtime.ts');

  return {
    simulateStrategy: createSimulateStrategy(createRuntimeServerRouter),
  };
};

export const createServerRouter: typeof createRouter = (config) =>
  createRouter({ simulate, ...config });
