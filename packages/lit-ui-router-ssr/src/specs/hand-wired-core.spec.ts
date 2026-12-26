// A plain @uirouter/core router wired for lit views with `LitViewConfig` from `lit-ui-router/pure`, which registers the resolve context builder such a router lacks. No UIRouterLit is built here.
import '../register.js';
import { element, parseMarkup, text } from '@tools/lit-test-env/ssr-tree.ts';
import { servicesPlugin, UIRouter } from '@uirouter/core';
import type { StateDeclaration } from '@uirouter/core';
import { html } from 'lit';
import type { TemplateResult } from 'lit';
import { LitViewConfig, litViewsBuilder } from 'lit-ui-router/pure';
import type { UIRouterLit, UIViewInjectedProps } from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';
import { settle } from 'ui-router-server/ssr';
import { expect, it } from 'vitest';

import { uiViewSlot } from '../client.js';
import { renderToString } from '../render.js';
import './tags.js';

it('draws a hand-wired core router’s view with its resolves', async () => {
  const router = installServerLocation(new UIRouter());
  router.plugin(servicesPlugin);
  router.viewService._pluginapi._viewConfigFactory(
    'lit',
    (path, decl) => new LitViewConfig(path, decl),
  );
  // oxlint-disable-next-line typescript/no-deprecated -- the public way to wire a core router for lit views
  router.stateRegistry.decorator('views', litViewsBuilder);

  const user: StateDeclaration & { component: unknown } = {
    name: 'user',
    url: '/user',
    resolve: { user: () => 'Ada' },
    component: ({ resolves }: UIViewInjectedProps): TemplateResult =>
      html`<p>user=${String(resolves.user)}</p>`,
  };

  router.stateRegistry.register(user);
  await settle(router, '/user');

  const { html: markup } = renderToString(
    html`<ui-view>${uiViewSlot()}</ui-view>`,
    // SAFETY: a render reads a core router's own members; UIRouterLit only adds start()
    { router: router as UIRouterLit },
  );

  expect(text(element(parseMarkup(markup), 'p'))).toBe('user=Ada');
});
