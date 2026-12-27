import { prerender } from 'ui-router-server/prerender';
import { definePrerender } from 'ui-router-server/vite';

import { mounts } from './routes.ts';

export default definePrerender((site) =>
  prerender({
    ...site,
    outDir: `${site.outDir}/nested`,
    mounts,
    paths: ['/about'],
    render: (_verdict, { path }) => `<p>nested ${path}</p>`,
  }),
);
