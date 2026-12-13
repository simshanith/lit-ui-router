import { describe, it, expect, afterEach } from 'vitest';
import { html } from 'lit';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';

import {
  type LitStateDeclaration,
  UIRouterLit,
  UIRouterLitElement,
  UiView,
  viewRendered,
} from '../runtime.js';
import { tick, waitForUpdate } from './test-utils.js';

describe('lit-ui-router/runtime placeholder router upgrade', () => {
  const cleanups: (() => void)[] = [];

  afterEach(() => {
    while (cleanups.length) {
      cleanups.pop()?.();
    }
  });

  it('mints a runtime UIRouterLit placeholder when <ui-router> has no uiRouter and upgrades cleanly', async () => {
    const container = document.createElement('div');
    const routerEl = new UIRouterLitElement();

    container.appendChild(routerEl);
    document.body.appendChild(container);
    await waitForUpdate(routerEl);

    const placeholder = routerEl.uiRouter;
    expect(placeholder).toBeInstanceOf(UIRouterLit);

    const view = new UiView();
    routerEl.appendChild(view);
    await waitForUpdate(view);
    expect(view.uiRouter).toBe(placeholder);

    const realRouter = new UIRouterLit();
    realRouter.plugin(memoryLocationPlugin);

    const ready: LitStateDeclaration = {
      name: 'ready',
      url: '/ready',
      component: () => html`<div class="upgraded">Upgraded</div>`,
    };

    realRouter.stateRegistry.register(ready);

    cleanups.push(() => {
      container.remove();
      realRouter.dispose();
      placeholder?.dispose();
    });

    routerEl.uiRouter = realRouter;
    await waitForUpdate(routerEl);
    realRouter.start();
    await tick();

    expect(view.uiRouter).toBe(realRouter);

    const p = realRouter.stateService.go('ready');
    await viewRendered(realRouter, p.transition);

    expect(view.querySelector('.upgraded')?.textContent).toBe('Upgraded');
  });
});
