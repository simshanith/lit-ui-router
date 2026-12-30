import { bindings, defineConfig } from 'cf/config';

import * as entrypoint from './index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'altitude-atlas',
    compatibilityDate: '2026-11-16',
    entrypoint,
    workersDev: true,
    domains: ['atlas.lit-ui-router.dev'],
    observability: {
      enabled: true,
      // Names a destination set up on the account, which holds the endpoint and key.
      traces: { enabled: true, destinations: ['honeycomb-traces'] },
    },
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
      // A request is traced only when the Worker runs; the hashed assets are served without it.
      runWorkerFirst: ['/*', '!/assets/*'],
    },
    env: { ASSETS: bindings.assets() },
  },
});
