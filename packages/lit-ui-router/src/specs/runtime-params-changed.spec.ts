import { describe, it, expect } from 'vitest';
import { html, LitElement } from 'lit';
import {
  memoryLocationPlugin as coreMemory,
  type RawParams,
} from '@uirouter/core';
import { memoryLocationPlugin as runtimeMemory } from 'ui-router-runtime/location/memory';

import { UIRouterLit as CoreRouter } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import { UIRouterLit as RuntimeRouter } from '../runtime-core.js';
import { UIRouterLitElement } from '../ui-router.js';
import { UiView } from '../ui-view.js';
import '../ui-router.register.js';
import '../ui-view.register.js';
import { viewRendered } from '../view-rendered.js';

// An onSuccess hook the app registered before any <ui-view> starts another transition: the outgoing view must not hear uiOnParamsChanged.

const calls: string[] = [];

class ParamsList extends LitElement {
  uiOnParamsChanged(params: RawParams) {
    calls.push(JSON.stringify(params));
  }

  render() {
    return html`<p>list</p>`;
  }
}

customElements.define('runtime-params-list', ParamsList);

const states: LitStateDeclaration[] = [
  { name: 'list', url: '/list', component: ParamsList },
  { name: 'detail', url: '/detail/:id', component: () => html`<p>detail</p>` },
  { name: 'other', url: '/other', component: () => html`<p>other</p>` },
];

const coreRouter = () => {
  const router = new CoreRouter();
  router.plugin(coreMemory);

  return router;
};

const runtimeRouter = () => {
  const router = new RuntimeRouter();
  router.plugin(runtimeMemory);

  // SAFETY: <ui-router> drives either engine's router through the same structural surface
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime router shares no nominal type with core's
  return router as unknown as CoreRouter;
};

const run = async (engine: 'core' | 'runtime') => {
  calls.length = 0;

  const router = engine === 'core' ? coreRouter() : runtimeRouter();
  router.stateService.defaultErrorHandler(() => undefined);

  for (const state of states) router.stateRegistry.register(state);

  router.transitionService.onSuccess({ to: 'detail' }, () => {
    void router.stateService.go('other');
  });

  const routerEl = new UIRouterLitElement();
  routerEl.uiRouter = router;
  const view = new UiView();
  routerEl.append(view);
  document.body.append(routerEl);
  await view.updateComplete;
  router.start();

  await viewRendered(router, router.stateService.go('list').transition);
  const detail = router.stateService.go('detail', { id: '7' });
  await detail.catch(() => undefined);
  await viewRendered(router);

  routerEl.remove();
  router.dispose();

  return [...calls];
};

describe('uiOnParamsChanged when an onSuccess hook moves on', () => {
  it('stays silent on the outgoing class component, on either engine', async () => {
    expect(await run('core')).toEqual([]);
    expect(await run('runtime')).toEqual([]);
  });
});
