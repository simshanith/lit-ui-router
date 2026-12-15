import { describe, it, expect, afterEach } from 'vitest';
import { html, LitElement, nothing, render } from 'lit';
import { cache } from 'lit/directives/cache.js';
import type { RawParams } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';

import {
  type LitStateDeclaration,
  UIRouterLit,
  UIRouterLitElement,
  UiView,
  viewRendered,
} from '../runtime.js';
import { tick, waitForUpdate } from './test-utils.js';
// The tag-map entry for the template linter; runtime.js already defined this same class.
import '../ui-view.register.js';

// Browser-only: lit's cache() reconnect and in-place upgrade on real engines, under lit-ui-router/runtime.

let constructed = 0;

class RuntimeStarLeaf extends LitElement {
  static properties = { starId: { type: String } };

  declare starId: string;

  constructor() {
    super();
    constructed += 1;
  }

  uiOnParamsChanged(params: RawParams) {
    // SAFETY: the 'star' state declares starId as a string path param
    this.starId = params.starId as string;
  }

  protected createRenderRoot() {
    return this;
  }

  render() {
    return html`<p class="leaf">${this.starId}</p>`;
  }
}

customElements.define('runtime-star-leaf', RuntimeStarLeaf);

const star: LitStateDeclaration = {
  name: 'star',
  url: '/star/:starId',
  params: { starId: { dynamic: true } },
  component: RuntimeStarLeaf,
};

const createRouter = () => {
  const router = new UIRouterLit();
  router.plugin(memoryLocationPlugin);
  router.stateRegistry.register(star);

  return router;
};

const go = async (router: UIRouterLit, starId: string) => {
  const going = router.stateService.go('star', { starId });
  await viewRendered(router, going.transition);
};

describe('lit-ui-router/runtime in real engines', () => {
  const cleanups: (() => void)[] = [];

  afterEach(() => {
    while (cleanups.length) cleanups.pop()?.();
  });

  it('keeps the element of a cached view and hands it the params it missed', async () => {
    constructed = 0;
    const router = createRouter();
    const routerEl = new UIRouterLitElement();
    routerEl.uiRouter = router;
    const slot = document.createElement('div');
    routerEl.append(slot);
    document.body.append(routerEl);
    cleanups.push(() => {
      routerEl.remove();
      router.dispose();
    });
    await waitForUpdate(routerEl);

    const view = (show: boolean) =>
      html`${cache(show ? html`<ui-view></ui-view>` : nothing)}`;

    render(view(true), slot);
    router.start();
    await go(router, 'sun');
    const uiView = slot.querySelector('ui-view')!;
    // SAFETY: the 'star' state renders a RuntimeStarLeaf as the view's child
    const leaf = uiView.routedElement as RuntimeStarLeaf;
    await go(router, 'rigel');
    expect(leaf.starId).toBe('rigel');

    render(view(false), slot);
    await tick();
    expect(uiView.isConnected).toBe(false);
    await go(router, 'vega');
    render(view(true), slot);
    await waitForUpdate(uiView);
    await waitForUpdate(leaf);

    expect(slot.querySelector('ui-view')).toBe(uiView);
    expect(uiView.routedElement).toBe(leaf);
    expect(constructed).toBe(1);
    expect(uiView.querySelector('.leaf')?.textContent).toBe('vega');
  });

  it('takes a uiRouter set before <ui-router> upgrades', async () => {
    const router = createRouter();
    const tag = 'runtime-late-ui-router';
    const routerEl = document.createElement(tag);
    const view = new UiView();
    routerEl.append(view);
    document.body.append(routerEl);
    // SAFETY: the element upgrades to a UIRouterLitElement subclass below; until then the property is an own field
    (routerEl as UIRouterLitElement).uiRouter = router;
    cleanups.push(() => {
      routerEl.remove();
      router.dispose();
    });

    customElements.define(tag, class extends UIRouterLitElement {});
    // SAFETY: defined just above as a UIRouterLitElement subclass
    const upgraded = routerEl as UIRouterLitElement;
    await waitForUpdate(upgraded);
    await waitForUpdate(view);

    expect(upgraded).toBeInstanceOf(UIRouterLitElement);
    expect(upgraded.uiRouter).toBe(router);
    expect(view.uiRouter).toBe(router);

    router.start();
    await go(router, 'sun');
    expect(view.routedElement).toBeInstanceOf(RuntimeStarLeaf);
  });
});
