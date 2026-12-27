// The app register-upgrade.browser.spec.ts serves. It imports no `register`: the spec loads that one first.
import { html } from 'lit';
import type { TemplateResult } from 'lit';
import { UIRouterLit } from 'lit-ui-router/pure';
import type { LitStateDeclaration } from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';

import { uiViewSlot } from '../client.js';
import './tags.js';

const view = (): TemplateResult => html`<ui-view>${uiViewSlot()}</ui-view>`;

const states: LitStateDeclaration[] = [
  {
    name: 'shell',
    url: '/shell',
    component: ({ resolves }) =>
      html`<h1>shell ${String(resolves.greeting)}</h1>
        ${view()}`,
    resolve: { greeting: () => 'hello' },
  },
  {
    name: 'shell.detail',
    url: '/detail',
    component: () => html`<p>leaf</p>`,
  },
];

/** A router serving the fixture's states, on the in-memory server location in both halves. */
export const makeRouter = (): UIRouterLit => {
  const router = installServerLocation(new UIRouterLit(), {
    urlConfig: { strict: false },
  });

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

/** The page both halves render. */
export const page = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${router}>${view()}</ui-router>`;
