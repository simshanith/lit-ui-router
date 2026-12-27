import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { UIRouterLit } from 'lit-ui-router/pure';
import { definePrerender } from 'lit-ui-router-ssr/vite';
import { installServerLocation } from 'ui-router-server/location';

import { states } from './app.ts';
import { mounts, paths } from './routes.ts';

const router = installServerLocation(new UIRouterLit(), {
  urlConfig: { strict: false },
});

for (const state of states) router.stateRegistry.register(state);

router.urlService.rules.otherwise({ state: 'notFound' });

export default definePrerender(() => ({
  mounts,
  router,
  paths,
  // SAFETY: hono returns a promise only when a promise is interpolated.
  template: ({ globals }) =>
    html`<p>${globals.current.name}: ${'a & <b>'}</p>` as HtmlEscapedString,
}));
