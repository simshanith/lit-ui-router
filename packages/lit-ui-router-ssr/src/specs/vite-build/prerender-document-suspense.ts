import { html } from 'hono/html';
import { jsx } from 'hono/jsx';
import { Suspense } from 'hono/jsx/streaming';
import type { HtmlEscapedString } from 'hono/utils/html';
import { UIRouterLit } from 'lit-ui-router/pure';
import { definePrerender } from 'lit-ui-router-ssr/vite';
import { installServerLocation } from 'ui-router-server/location';

import { page, states } from './app.ts';
import { mounts, paths } from './routes.ts';

const router = installServerLocation(new UIRouterLit(), {
  urlConfig: { strict: false },
});

for (const state of states) router.stateRegistry.register(state);

router.urlService.rules.otherwise({ state: 'notFound' });

const Late = async (): Promise<HtmlEscapedString> => {
  await Promise.resolve();

  return html`<b>late</b>`;
};

export default definePrerender(() => ({
  mounts,
  router,
  paths,
  template: page,
  document: () =>
    html`${jsx(Suspense, { fallback: 'loading' }, jsx(Late, {}))}`,
}));
