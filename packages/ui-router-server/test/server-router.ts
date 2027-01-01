// The root createServerRouter with the current simulate entry's loader supplied, so 'simulate' mounts build as they do in an app.
import { createServerRouter as createRouter } from '../src/index.ts';
import type { SimulateLoader } from '../src/index.ts';
import { createRuntimeServerRouter, simulateEntry } from './router-kind.ts';

export const simulate: SimulateLoader = async () => {
  const entry = simulateEntry();

  if (entry === 'simulate') return import('../src/strategies-simulate.ts');

  if (entry === 'simulate-runtime')
    return import('../src/strategies-simulate-runtime.ts');

  const { createSimulateStrategy } =
    await import('../src/strategies-simulate-router.ts');

  return {
    simulateStrategy: createSimulateStrategy(createRuntimeServerRouter),
  };
};

export const createServerRouter: typeof createRouter = (config) =>
  createRouter({ simulate, ...config });
