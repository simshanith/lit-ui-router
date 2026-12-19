import { describe, it, expect } from 'vitest';
import { html, LitElement } from 'lit';
import type { RawParams } from '@uirouter/core';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';

import type { UIRouterLit as CoreRouter } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import { UIRouterLit as RuntimeRouter } from '../runtime-core.js';
import { UiViewController } from '../ui-view-controller.js';
import { viewRendered } from '../view-rendered.js';

// ui-router-runtime's path nodes carry no resolvables, so the outlet renders and diffs params without a resolve context.

const calls: string[] = [];

class RuntimeOutletDetail extends LitElement {
  uiOnParamsChanged(params: RawParams) {
    calls.push(JSON.stringify(params));
  }

  render() {
    return html`<p class="detail">detail</p>`;
  }
}

customElements.define('runtime-outlet-detail', RuntimeOutletDetail);

const states: LitStateDeclaration[] = [
  {
    name: 'list',
    url: '/list',
    component: () => html`<p class="list">list</p>`,
  },
  {
    name: 'detail',
    url: '/detail/:id',
    params: { id: { dynamic: true } },
    component: RuntimeOutletDetail,
  },
];

const runtime = new RuntimeRouter();

runtime.plugin(memoryLocationPlugin);

// SAFETY: the controller drives either engine's router through the same structural surface
// oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime router shares no nominal type with core's
const router = runtime as unknown as CoreRouter;

for (const state of states) router.stateRegistry.register(state);

class RuntimeOutletApp extends LitElement {
  readonly view = new UiViewController(this, { router });

  render() {
    return html`<main>${this.view.outlet()}</main>`;
  }
}

customElements.define('runtime-outlet-app', RuntimeOutletApp);

describe('UiViewController on ui-router-runtime', () => {
  it('renders the routed component and reports changed params', async () => {
    const app = new RuntimeOutletApp();
    document.body.append(app);
    await app.updateComplete;
    router.start();

    await viewRendered(router, router.stateService.go('list').transition);
    expect(app.shadowRoot!.querySelector('main p.list')).not.toBeNull();

    await viewRendered(
      router,
      router.stateService.go('detail', { id: '7' }).transition,
    );
    expect(app.shadowRoot!.querySelector('main p.list')).toBeNull();
    expect(app.view.routedElement).toBeInstanceOf(RuntimeOutletDetail);
    expect(calls).toEqual([]);

    await viewRendered(
      router,
      router.stateService.go('detail', { id: '8' }).transition,
    );
    expect(calls).toEqual(['{"id":"8"}']);

    app.remove();
    router.dispose();
  });
});
