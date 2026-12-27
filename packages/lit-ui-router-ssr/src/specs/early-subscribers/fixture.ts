// The app early-subscribers.browser.spec.ts serves: two nested states, and an `<app-nav>` beside the root view.
import { html } from 'lit';
import type { TemplateResult } from 'lit';
import { UIRouterLit } from 'lit-ui-router/pure';
import type { LitStateDeclaration } from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';

import { uiViewSlot } from '../../client.js';
import '../tags.js';

const view = (): TemplateResult => html`<ui-view>${uiViewSlot()}</ui-view>`;

const states: LitStateDeclaration[] = [
  {
    name: 'shell',
    url: '/shell',
    component: () =>
      html`<h1>shell</h1>
        ${view()}`,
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

/** The page both halves render. The bare server leaves `<app-nav>` undefined. */
export const page = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${router}
    ><!-- @ts-expect-error --><app-nav
    ></app-nav>${view()}</ui-router
  >`;
