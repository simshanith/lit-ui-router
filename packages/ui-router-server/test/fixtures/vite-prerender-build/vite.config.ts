// Loaded by the `vite build` runs of vite-prerender-build.test.ts.
import { createServerRouter } from 'ui-router-server';
import { serverRouterPlugin } from 'ui-router-server/vite';
import { defineConfig, mergeConfig } from 'vite';

import { mounts } from '../vite-prerender/src/routes.ts';
import { rowsConfig } from './plugins.ts';

export default defineConfig(
  mergeConfig(rowsConfig(), {
    plugins: [
      serverRouterPlugin(createServerRouter({ mounts }), {
        prerender: './src/prerender.ts',
      }),
    ],
  }),
);
