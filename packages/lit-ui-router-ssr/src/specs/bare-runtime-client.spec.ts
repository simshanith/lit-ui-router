// bootstrap() on a ui-router-runtime router with a url and nothing more; bare-runtime.spec.ts is its server half.
import '../register.js';
import { html } from 'lit';
import type { TemplateResult } from 'lit';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { settle } from 'ui-router-server/ssr';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ContextRouter } from 'lit-ui-router/context';

import { UIRouterLit } from '../../../lit-ui-router/src/runtime-pure.ts';
import type { LitStateDeclaration } from '../../../lit-ui-router/src/runtime-pure.ts';
import { bootstrap, uiViewSlot } from '../client.js';
import type { BootstrapResult } from '../client.js';
import { renderPage } from '../render.js';
import { UiViewRenderer } from '../ui-view-renderer.js';
import { serve } from './round-trip.js';
import './tags.js';

const injected = vi.fn<(tokens: string[]) => void>();

const bareRouter = (): UIRouterLit => {
  const router = new UIRouterLit();
  router.plugin(urlRulesPlugin);
  router.plugin(memoryLocationPlugin);

  const sheet: LitStateDeclaration = {
    name: 'sheet',
    url: '/sheet/:num',
    component: ({ resolves, transition }): TemplateResult => {
      injected(Object.keys(resolves));

      return html`<p>sheet ${String(transition?.params().num)}</p>`;
    },
  };

  router.stateRegistry.register(sheet);

  return router;
};

// SAFETY: this program types `ContextRouter` as core's router; an app on the runtime loads its tag map, which types it as this one.
const asContextRouter = (router: UIRouterLit): ContextRouter =>
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the two routers' types do not overlap enough for one assertion
  router as unknown as ContextRouter;

const page = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${asContextRouter(router)}
    ><ui-view>${uiViewSlot()}</ui-view></ui-router
  >`;

const drawAt = async (path: string): Promise<string> => {
  const router = bareRouter();
  await settle(router, path);

  return renderPage(page(router), asContextRouter(router), new EventTarget(), [
    UiViewRenderer,
  ]);
};

const bootAt = async (
  container: HTMLElement,
  path: string,
): Promise<BootstrapResult & { router: UIRouterLit }> => {
  const router = bareRouter();
  router.urlService!.url(path);
  injected.mockClear();

  const result = await bootstrap(
    asContextRouter(router),
    container,
    page(router),
  );

  return { ...result, router };
};

const sheetText = (container: HTMLElement): string | undefined =>
  container.querySelector('p')?.textContent;

afterEach(() => {
  document.body.replaceChildren();
});

describe('bootstrap() on a ui-router-runtime router with urlRulesPlugin and a location only', () => {
  it('adopts the served view, which receives its transition and no resolves', async () => {
    const { container } = serve(await drawAt('/sheet/7B'));
    const served = container.querySelector('p');

    const { outcome, signature, views, error } = await bootAt(
      container,
      '/sheet/7B',
    );

    expect(error).toBeUndefined();
    expect({ outcome, signature }).toEqual({
      outcome: 'adopted',
      signature: 'matched',
    });
    expect(views.get('$default')?.outcome).toBe('adopted');
    expect(container.querySelector('p')).toBe(served);
    expect(injected).toHaveBeenLastCalledWith(['$transition$']);
  });

  it('routes the adopted page', async () => {
    const { container } = serve(await drawAt('/sheet/7B'));
    const { router } = await bootAt(container, '/sheet/7B');

    await router.stateService.go('sheet', { num: '8C' });

    await vi.waitFor(() => {
      expect(sheetText(container)).toBe('sheet 8C');
    });
    expect(injected).toHaveBeenLastCalledWith(['$transition$']);
  });

  it('renders a page the server never drew', async () => {
    const container = document.createElement('div');
    document.body.append(container);

    const { outcome, signature, error } = await bootAt(container, '/sheet/7B');

    expect(error).toBeUndefined();
    expect({ outcome, signature }).toEqual({
      outcome: 'cold',
      signature: 'absent',
    });
    await vi.waitFor(() => {
      expect(sheetText(container)).toBe('sheet 7B');
    });
  });
});
