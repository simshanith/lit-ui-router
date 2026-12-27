import { describe, it, expect } from 'vitest';
import { html } from 'lit';
import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter,
  type StateDeclaration,
} from '@uirouter/core';

import { LitViewConfig, litViewsBuilder } from '../core.js';
import type { UIRouterLit } from '../core.js';
import type { UIViewInjectedProps } from '../interface.js';
import { UIRouterLitElement } from '../ui-router.js';
import { UiView } from '../ui-view.js';
import '../ui-router.register.js';
import '../ui-view.register.js';
import { viewRendered } from '../view-rendered.js';

// A plain @uirouter/core router wired for lit views through the public LitViewConfig and litViewsBuilder.

describe('a hand-wired @uirouter/core router', () => {
  it("injects core's resolves and the state's own", async () => {
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(memoryLocationPlugin);
    router.viewService._pluginapi._viewConfigFactory(
      'lit',
      (path, decl) => new LitViewConfig(path, decl),
    );
    // oxlint-disable-next-line typescript/no-deprecated -- the hand-wiring the review reproduced uses it
    router.stateRegistry.decorator('views', litViewsBuilder);

    let seen: UIViewInjectedProps | undefined;

    const home: StateDeclaration & { component: unknown } = {
      name: 'home',
      url: '/home',
      resolve: { user: () => 'ada' },
      component: (props: UIViewInjectedProps) => {
        seen = props;

        return html`<p>home</p>`;
      },
    };

    router.stateRegistry.register(home);

    // SAFETY: <ui-router> drives a core router structurally; UIRouterLit only adds start()
    const routed = router as UIRouterLit;
    const routerEl = new UIRouterLitElement();
    routerEl.uiRouter = routed;
    const view = new UiView();
    routerEl.append(view);
    document.body.append(routerEl);
    await view.updateComplete;

    const going = router.stateService.go('home');
    await viewRendered(routed, going.transition);

    expect(Object.keys(seen!.resolves).sort()).toEqual([
      '$state$',
      '$stateParams',
      '$transition$',
      'user',
    ]);
    expect(seen!.resolves.user).toBe('ada');
    expect(seen!.transition).toBe(going.transition);

    routerEl.remove();
    router.dispose();
  });
});
