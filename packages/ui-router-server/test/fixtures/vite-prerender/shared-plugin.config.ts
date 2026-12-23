// Loaded by vite-prerender.test.ts: each environment's resolve makes new plugins, except where Vite shares one.
import { createServerRouter } from 'ui-router-server';
import { serverRouterPlugin } from 'ui-router-server/vite';

import { mounts } from './src/routes.ts';

const ids = ['virtual:highlighted-code', 'virtual:build-only'];

export default {
  plugins: [
    {
      name: 'fixture-shared',
      sharedDuringBuild: true,
      resolveId: (id: string) => (ids.includes(id) ? `\0${id}` : undefined),
      load: (id: string) =>
        ids.includes(id.slice(1))
          ? `export const snippet = 'shared'; export const isBuild = true; export const marker = 'shared';`
          : undefined,
    },
    serverRouterPlugin(createServerRouter({ mounts }), {
      prerender: './src/prerender-plugins.ts',
    }),
  ],
};
