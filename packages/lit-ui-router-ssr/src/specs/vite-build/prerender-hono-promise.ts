import { html } from 'hono/html';
import { definePrerender } from 'lit-ui-router-ssr/vite';

import { mounts, paths } from './routes.ts';
import { appRouter } from './script.ts';

// An interpolated promise makes hono return a promise of the page.
export default definePrerender(() => ({
  mounts,
  router: appRouter(),
  paths,
  template: ({ globals }) =>
    html`<p>${globals.current.name}: ${Promise.resolve('a & <b>')}</p>`,
}));
