// What a directive in parked fallback can still reach: its fragment is outside the document, so the view answers for it.
import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  parentUiViewContext,
  provideContext,
  requestContext,
  requestRouter,
  routerContext,
} from '../context.js';
import type { Context } from '../context.js';
import type { UIRouterLit } from '../core.js';
import { seekParentView, uiRouterContextEventName } from '../events.js';
import type { UiView } from '../ui-view.js';
import '../ui-view.register.js';
import {
  createTestRouter,
  routerGo,
  tick,
  waitForUpdate,
} from './test-utils.js';

describe('parked fallback', () => {
  // SAFETY: `__context__` is a phantom brand with no runtime value
  const localeContext = { name: 'locale' } as Context<{ name: string }, string>;

  let container: HTMLElement;
  let router: UIRouterLit;
  let outer: UiView;
  let view: UiView;
  let link: HTMLElement;

  // A view nested in `outer`, its fallback link parked behind a routed component.
  beforeEach(async () => {
    container = document.createElement('div');
    document.body.append(container);

    router = createTestRouter([
      {
        name: 'parent',
        url: '/parent',
        component: () => html`<ui-view><a class="link">child</a></ui-view>`,
      },
      {
        name: 'parent.child',
        url: '/child',
        component: () => html`<p class="child">Child</p>`,
      },
    ]);

    const uiRouterEl = document.createElement('ui-router');
    uiRouterEl.uiRouter = router;
    container.append(uiRouterEl);
    outer = document.createElement('ui-view');
    uiRouterEl.append(outer);
    await waitForUpdate(outer);
    await routerGo(router, 'parent');
    await tick();
    view = outer.querySelector('ui-view')!;
    link = view.querySelector<HTMLElement>('.link')!;
    await routerGo(router, 'parent.child');
    await tick();

    expect(link.isConnected).toBe(false);
  });

  afterEach(() => container.remove());

  const seekHouseRouter = (): UIRouterLit | undefined => {
    const event = new CustomEvent<{ uiRouter?: UIRouterLit }>(
      // eslint-disable-next-line typescript/no-deprecated -- the house path stays answered until 2.0 (#874)
      uiRouterContextEventName,
      { bubbles: true, composed: true, detail: {} },
    );

    link.dispatchEvent(event);

    return event.detail.uiRouter;
  };

  it('reaches the router over both protocols', () => {
    expect(requestRouter(link)).toBe(router);
    expect(seekHouseRouter()).toBe(router);
  });

  it('reaches the view above as its parent view, not the view it is parked for', () => {
    expect(seekParentView(link)).toBe(outer);
    expect(requestContext(link, parentUiViewContext)).toBe(outer);
  });

  it('reaches a provider of any other context above the view', () => {
    const release = provideContext(container, localeContext, 'en');

    expect(requestContext(link, localeContext)).toBe('en');
    release();
  });

  it('reaches nothing while its view is detached', () => {
    view.remove();

    expect(requestRouter(link)).toBeUndefined();
    expect(seekHouseRouter()).toBeUndefined();
    expect(seekParentView(link)).toBeNull();
  });

  it('asks above a view that has no router of its own yet', async () => {
    // the view warns that nothing above it provided a router
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bare = document.createElement('ui-view');
    bare.innerHTML = '<a class="early">early</a>';
    const early = bare.querySelector('.early')!;
    container.append(bare);
    const release = provideContext(container, routerContext, router);

    // still parked: the capture ran at connect, the first render has not
    expect(early.isConnected).toBe(false);
    expect(requestRouter(early)).toBe(router);
    release();
    await waitForUpdate(bare);
    warn.mockRestore();
  });
});
