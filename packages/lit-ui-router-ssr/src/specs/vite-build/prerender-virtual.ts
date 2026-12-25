import { html } from 'lit';
import { UIRouterLit } from 'lit-ui-router/pure';
import type { LitStateDeclaration } from 'lit-ui-router/pure';
import { shadowElementRenderers } from 'lit-ui-router-ssr';
import { uiViewSlot } from 'lit-ui-router-ssr/client';
import 'lit-ui-router-ssr/register';
import '../tags.ts';
import { definePrerender } from 'lit-ui-router-ssr/vite';
import { installServerLocation } from 'ui-router-server/location';

import './code-plate.ts';
import { mounts } from './routes.ts';

const states: LitStateDeclaration[] = [
  {
    name: 'home',
    url: '/',
    component: () =>
      html`<h1>Docs</h1>
        <code-plate></code-plate>`,
  },
  { name: 'notFound', component: () => html`<h1>Not found</h1>` },
];

const router = installServerLocation(new UIRouterLit(), {
  urlConfig: { strict: false },
});

for (const state of states) router.stateRegistry.register(state);

router.urlService.rules.otherwise({ state: 'notFound' });

export default definePrerender(() => ({
  mounts,
  router,
  paths: ['/'],
  elementRenderers: shadowElementRenderers,
  template: (active) =>
    html`<ui-router .uiRouter=${active}
      ><ui-view>${uiViewSlot()}</ui-view></ui-router
    >`,
}));
