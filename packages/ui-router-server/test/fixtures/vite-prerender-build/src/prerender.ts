import { prerender } from 'ui-router-server/prerender';
import { definePrerender } from 'ui-router-server/vite';
import { source } from 'virtual:from-rollup-options';
import { started } from 'virtual:server-state';

import { mounts } from '../../vite-prerender/src/routes.ts';
import inlineCss from './inline.css?inline';
import legacy from './legacy.cjs';
import logo from './logo.svg';
import serverOnly from './server-only.svg';
import './site.css';
import { stamp } from './stamped.ts';

const rows = [
  `css inline: ${inlineCss.replaceAll(/\s+/g, ' ').trim()}`,
  `cjs: ${legacy.joined}`,
  `asset: ${logo}`,
  `asset of the script alone: ${serverOnly}`,
  `transform: ${stamp}`,
  `lifecycle: started ${String(started)}`,
  `rollupOptions plugin: ${source}`,
  `define: ${__ROWS_DEFINE__}`,
  `env: ${import.meta.env.MODE} ${import.meta.env.BASE_URL} ssr ${String(import.meta.env.SSR)}`,
];

export default definePrerender((site) =>
  prerender({
    ...site,
    mounts,
    paths: ['/'],
    render: () =>
      site.shellHtml.replace(
        '<div id="root"></div>',
        `<div id="root">${rows.map((row) => `<p>${row}</p>`).join('')}</div>`,
      ),
  }),
);
