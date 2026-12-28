import { html, raw } from 'hono/html';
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

const unsafe = 'a & <b>';

export default definePrerender(({ shellHtml }) => ({
  mounts,
  router,
  paths,
  template: page,
  document: (body, { file }) => {
    const [before, after] = shellHtml.split('<!--app-->');

    // `html` returns a promise only when one is interpolated.
    const text = file === 'about/index.html' ? Promise.resolve(unsafe) : unsafe;

    return html`${raw(before)}${raw(body)}
      <footer>${file}: ${text}</footer>
      ${raw(after)}`;
  },
}));
