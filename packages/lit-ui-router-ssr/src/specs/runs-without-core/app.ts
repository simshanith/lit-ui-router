// A ui-router-runtime app, by package name, so each import is a built entry.
import { html } from 'lit';
import type { TemplateResult } from 'lit';
import { uiViewSlot } from 'lit-ui-router-ssr/client';
import 'lit-ui-router-ssr/register';
import { UIRouterLit } from 'lit-ui-router/runtime/pure';
import type { LitStateDeclaration } from 'lit-ui-router/runtime/pure';
import type { ContextRouter } from 'lit-ui-router/context';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import '../tags.ts';

export const mounts = {
  '/': { routes: [{ name: 'sheet', url: '/sheet/:num' }] },
};

const sheet: LitStateDeclaration = {
  name: 'sheet',
  url: '/sheet/:num',
  resolve: { title: () => Promise.resolve('solar') },
  component: ({ transition, resolves }): TemplateResult =>
    html`<p>
      sheet ${String(transition?.params().num)} ${String(resolves.title)}
    </p>`,
};

export const buildRouter = (): ContextRouter => {
  const router = new UIRouterLit();
  router.plugin(urlRulesPlugin);
  router.plugin(memoryLocationPlugin, { html5Mode: true });
  router.plugin(resolvesPlugin);
  router.stateRegistry.register(sheet);

  // SAFETY: this program types `ContextRouter` as core's router; an app on the runtime loads its tag map, which types it as this one.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the two routers' types do not overlap enough for one assertion
  return router as unknown as ContextRouter;
};

export const page = (router: ContextRouter): TemplateResult =>
  html`<ui-router .uiRouter=${router}
    ><ui-view>${uiViewSlot()}</ui-view></ui-router
  >`;
