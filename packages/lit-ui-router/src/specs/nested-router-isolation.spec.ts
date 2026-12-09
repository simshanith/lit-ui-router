import { describe, it, expect, afterEach } from 'vitest';
import { html, LitElement, render } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { ContextProvider } from '@lit/context';

import {
  parentUiViewContext,
  provideRouter,
  requestContext,
  routerContext,
} from '../context.js';
import type { UIRouterLit } from '../core.js';
import { UI_SREF_TARGET_REMOVED_EVENT } from '../events.js';
import { srefActiveClass, srefAriaCurrent } from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import { SrefStatusController } from '../sref-status-controller.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import { UiView } from '../ui-view.js';
import '../ui-router.register.js';
import '../ui-view.register.js';
import {
  createTestRouter,
  routerGo,
  tick,
  waitForUpdate,
} from './test-utils.js';

@customElement('test-sref-container-host')
class SrefContainerHost extends LitElement {
  readonly status = new SrefStatusController(this);

  override createRenderRoot(): this {
    return this;
  }
}

@customElement('test-sref-named-host')
class SrefNamedHost extends LitElement {
  @property() state = 'sub';

  readonly status = new SrefStatusController(this);

  override connectedCallback(): void {
    this.status.retarget({ state: this.state });
    super.connectedCallback();
  }

  override createRenderRoot(): this {
    return this;
  }
}

@customElement('test-context-provider-host')
class ContextProviderHost extends LitElement {
  private readonly provider = new ContextProvider(this, {
    context: routerContext,
  });

  set router(value: UIRouterLit) {
    this.provider.setValue(value);
  }

  override createRenderRoot(): this {
    return this;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'test-sref-container-host': SrefContainerHost;
    'test-sref-named-host': SrefNamedHost;
    'test-context-provider-host': ContextProviderHost;
  }
}

/** What a connect throws: synchronously in happy-dom, as a reported window error in a browser. */
const connectErrors = (connect: () => void): unknown[] => {
  const errors: unknown[] = [];

  const onError = (event: ErrorEvent): void => {
    event.preventDefault();
    errors.push(event.error);
  };

  window.addEventListener('error', onError);

  try {
    connect();
  } catch (error) {
    errors.push(error);
  } finally {
    window.removeEventListener('error', onError);
  }

  return errors;
};

describe('nested router isolation', () => {
  const disposers: Array<() => void> = [];

  const track = (router: UIRouterLit): UIRouterLit => {
    disposers.push(() => router.dispose());

    return router;
  };

  afterEach(() => {
    document.body.innerHTML = '';

    while (disposers.length) {
      disposers.pop()?.();
    }
  });

  describe('#2633: nested <ui-router> stops uiSrefTarget / uiSrefTargetRemoved events', () => {
    it('prevents outer uiSrefActive and srefActiveClass/srefAriaCurrent from adopting inner uiSref / srefHref targets', async () => {
      const outerRouter = track(
        createTestRouter([
          { name: 'outer', url: '/outer' },
          { name: 'shared', url: '/shared' },
        ]),
      );

      const innerRouter = track(
        createTestRouter([
          { name: 'inner', url: '/inner' },
          { name: 'shared', url: '/shared' },
        ]),
      );

      await routerGo(outerRouter, 'shared');
      await routerGo(innerRouter, 'inner');

      const root = document.createElement('div');
      document.body.append(root);

      const renderTree = (showInnerLinks: boolean): void => {
        render(
          html`<ui-router .uiRouter=${outerRouter}>
            <div
              id="outer-active"
              ${uiSrefActive({ activeClasses: ['active'] })}
              class=${srefActiveClass({ activeClasses: ['attr-active'] })}
              aria-current=${srefAriaCurrent({})}
            >
              <ui-router .uiRouter=${innerRouter}>
                ${
                  showInnerLinks
                    ? html`
                        <a id="inner-sref" ${uiSref('shared')}>Inner sref</a>
                        <a id="inner-href" href=${srefHref('shared')}
                          >Inner href</a
                        >
                      `
                    : html``
                }
              </ui-router>
            </div>
          </ui-router>`,
          root,
        );
      };

      renderTree(true);
      await tick(20);

      const outerActive = root.querySelector('#outer-active')!;
      const outerRemovedEvents: Event[] = [];
      outerActive.addEventListener(UI_SREF_TARGET_REMOVED_EVENT, (e) => {
        outerRemovedEvents.push(e);
      });

      // Outer container must not adopt inner links' targets (even though outerRouter is at 'shared')
      expect(outerActive.classList.contains('active')).toBe(false);
      expect(outerActive.classList.contains('attr-active')).toBe(false);
      expect(outerActive.hasAttribute('aria-current')).toBe(false);

      // Removing inner links dispatches uiSrefTargetRemoved, which must stop at nested <ui-router>
      renderTree(false);
      await tick(20);

      expect(outerRemovedEvents).toHaveLength(0);
    });

    it('prevents outer SrefStatusController from adopting inner uiSref / srefHref targets', async () => {
      const outerRouter = track(
        createTestRouter([{ name: 'shared', url: '/shared' }]),
      );

      const innerRouter = track(
        createTestRouter([{ name: 'shared', url: '/shared' }]),
      );

      await routerGo(outerRouter, 'shared');
      await routerGo(innerRouter, 'shared');

      const outerRouterEl = document.createElement('ui-router');
      outerRouterEl.uiRouter = outerRouter;
      document.body.append(outerRouterEl);

      const outerCtrl = document.createElement('test-sref-container-host');
      outerRouterEl.append(outerCtrl);

      const innerRouterEl = document.createElement('ui-router');
      innerRouterEl.uiRouter = innerRouter;
      outerCtrl.append(innerRouterEl);

      const innerCtrl = document.createElement('test-sref-container-host');
      innerRouterEl.append(innerCtrl);

      render(
        html`<a ${uiSref('shared')}>Inner sref</a>
          <a href=${srefHref('shared')}>Inner href</a>`,
        innerCtrl,
      );
      await tick(20);

      expect(outerCtrl.status.targetStates).toEqual([]);
      expect(outerCtrl.status.active).toBe(false);

      expect(innerCtrl.status.targetStates).toHaveLength(2);
      expect(innerCtrl.status.active).toBe(true);
    });
  });

  describe('#2635: sub-router without <ui-router> inside an outer <ui-view>', () => {
    it('roots a view under provideRouter() with another router, and keeps its links from an outer container', async () => {
      const outerRouter = track(
        createTestRouter([
          { name: 'outer', url: '/outer' },
          { name: 'outer.child', url: '/child' },
          { name: 'sub', url: '/sub' },
        ]),
      );

      const subRouter = track(
        createTestRouter([
          {
            name: 'sub',
            url: '/sub',
            component: () => html`<span class="sub-content">Sub</span>`,
          },
        ]),
      );

      await routerGo(outerRouter, 'sub');
      await routerGo(subRouter, 'sub');

      const outerRouterEl = document.createElement('ui-router');
      outerRouterEl.uiRouter = outerRouter;
      const outerView = document.createElement('ui-view');
      outerRouterEl.append(outerView);
      document.body.append(outerRouterEl);
      await waitForUpdate(outerView);

      const outerCtrl = document.createElement('test-sref-container-host');
      outerView.append(outerCtrl);

      const subRoot = document.createElement('div');
      disposers.push(provideRouter(subRoot, subRouter));
      outerCtrl.append(subRoot);

      render(
        html`<ui-view id="sub-view"></ui-view>
          <a id="sub-sref" ${uiSref('sub')}>Sub sref</a>
          <a id="sub-href" href=${srefHref('sub')}>Sub href</a>
          <test-sref-named-host
            id="sub-ctrl"
            state="sub"
          ></test-sref-named-host>`,
        subRoot,
      );
      await tick(30);

      const subView = subRoot.querySelector<UiView>('#sub-view')!;
      const subCtrl = subRoot.querySelector<SrefNamedHost>('#sub-ctrl')!;

      // the outer view is still the nearest, but not on this router
      expect(UiView.seekParentView(subRoot)).toBe(outerView);
      expect(UiView.seekParentView(subRoot, subRouter)).toBeNull();

      expect(subView.uiRouter).toBe(subRouter);
      expect(subView.uiViewData?.fqn).toBe('$default');
      expect(subView.querySelector('.sub-content')?.textContent).toBe('Sub');

      expect(subRoot.querySelector('#sub-sref')?.getAttribute('href')).toBe(
        '#/sub',
      );
      expect(subRoot.querySelector('#sub-href')?.getAttribute('href')).toBe(
        '#/sub',
      );

      // both routers are at 'sub', so only the router check keeps these apart
      expect(outerCtrl.status.targetStates).toEqual([]);
      expect(outerCtrl.status.active).toBe(false);

      expect(subCtrl.status.router).toBe(subRouter);
      expect(subCtrl.status.exact).toBe(true);
    });

    it('keeps one view tree under provideRouter() with the same router', async () => {
      const router = track(
        createTestRouter([
          {
            name: 'outer',
            url: '/outer',
            component: () => html`<span>Outer</span>`,
          },
          {
            name: 'outer.child',
            url: '/child',
            component: () => html`<span class="child-content">Child</span>`,
          },
        ]),
      );

      await routerGo(router, 'outer.child');

      const routerEl = document.createElement('ui-router');
      routerEl.uiRouter = router;
      const outerView = document.createElement('ui-view');
      routerEl.append(outerView);
      document.body.append(routerEl);
      await waitForUpdate(outerView);

      const host = document.createElement('div');
      disposers.push(provideRouter(host, router));
      outerView.append(host);

      render(
        html`<ui-view id="nested-view"></ui-view>
          <a id="rel-sref" ${uiSref('.child')}>Child</a>`,
        host,
      );
      await tick(30);

      const nestedView = host.querySelector<UiView>('#nested-view')!;

      expect(requestContext(host, parentUiViewContext)).toBe(outerView);
      expect(nestedView.uiViewData?.fqn).toBe('$default.$default');
      expect(nestedView.querySelector('.child-content')?.textContent).toBe(
        'Child',
      );
      expect(host.querySelector('#rel-sref')?.getAttribute('href')).toBe(
        '#/outer/child',
      );
    });

    it('keeps links under a bare @lit/context ContextProvider from every outer container', async () => {
      const outerRouter = track(
        createTestRouter([{ name: 'shared', url: '/shared' }]),
      );

      const subRouter = track(
        createTestRouter([{ name: 'shared', url: '/shared' }]),
      );

      await routerGo(outerRouter, 'shared');
      await routerGo(subRouter, 'shared');

      // connected first: happy-dom connects children before their parent
      const root = document.createElement('ui-router');
      root.uiRouter = outerRouter;
      document.body.append(root);

      const renderTree = (showLinks: boolean): void => {
        render(
          html`<test-sref-container-host id="outer-ctrl">
            <div
              id="outer-active"
              ${uiSrefActive({ activeClasses: ['active'] })}
              class=${srefActiveClass({ activeClasses: ['attr-active'] })}
              aria-current=${srefAriaCurrent({})}
            >
              <test-context-provider-host .router=${subRouter}>
                ${
                  showLinks
                    ? html`<a id="sub-sref" ${uiSref('shared')}>Sub sref</a>
                        <a id="sub-href" href=${srefHref('shared')}
                          >Sub href</a
                        >`
                    : html``
                }
              </test-context-provider-host>
            </div>
          </test-sref-container-host>`,
          root,
        );
      };

      renderTree(true);
      await tick(30);

      const outerActive = root.querySelector('#outer-active')!;
      const outerCtrl = root.querySelector<SrefContainerHost>('#outer-ctrl')!;

      expect(root.querySelector('#sub-sref')?.getAttribute('href')).toBe(
        '#/shared',
      );
      expect(outerActive.classList.contains('active')).toBe(false);
      expect(outerActive.classList.contains('attr-active')).toBe(false);
      expect(outerActive.hasAttribute('aria-current')).toBe(false);
      expect(outerCtrl.status.targetStates).toEqual([]);

      // the removals reach the containers too, which hold nothing to drop
      renderTree(false);
      await tick(30);

      expect(outerActive.classList.contains('active')).toBe(false);
      expect(outerCtrl.status.targetStates).toEqual([]);
    });

    it('ignores outer parentView under a bare @lit/context ContextProvider', async () => {
      const outerRouter = track(
        createTestRouter([
          { name: 'outer', url: '/outer' },
          { name: 'outer.child', url: '/child' },
        ]),
      );

      const subRouter = track(
        createTestRouter([
          {
            name: 'sub',
            url: '/sub',
            component: () => html`<span class="sub-content">Sub</span>`,
          },
          { name: 'sub.leaf', url: '/leaf' },
        ]),
      );

      await routerGo(outerRouter, 'outer');
      await routerGo(subRouter, 'sub');

      const outerRouterEl = document.createElement('ui-router');
      outerRouterEl.uiRouter = outerRouter;
      const outerView = document.createElement('ui-view');
      outerRouterEl.append(outerView);
      document.body.append(outerRouterEl);
      await waitForUpdate(outerView);

      const providerHost = document.createElement('test-context-provider-host');
      providerHost.router = subRouter;
      outerView.append(providerHost);
      await waitForUpdate(providerHost);

      render(
        html`<ui-view id="sub-view"></ui-view>
          <a id="sub-sref" ${uiSref('sub')}>Sub sref</a>
          <a id="sub-href" href=${srefHref('sub')}>Sub href</a>
          <test-sref-named-host
            id="sub-ctrl"
            state="sub"
          ></test-sref-named-host>`,
        providerHost,
      );
      await tick(30);

      const subView = providerHost.querySelector<UiView>('#sub-view')!;
      const subCtrl = providerHost.querySelector<SrefNamedHost>('#sub-ctrl')!;

      // Even though bare ContextProvider does not intercept ui-view-context,
      // UiView ignores outerView because outerView.uiRouter !== subRouter
      expect(subView.uiRouter).toBe(subRouter);
      expect(subView.uiViewData?.fqn).toBe('$default');
      expect(subView['parentView']).toBeNull();
      expect(subView.querySelector('.sub-content')?.textContent).toBe('Sub');

      // sref callers ignore outerView for subRouter
      expect(
        providerHost.querySelector('#sub-sref')?.getAttribute('href'),
      ).toBe('#/sub');
      expect(
        providerHost.querySelector('#sub-href')?.getAttribute('href'),
      ).toBe('#/sub');
      expect(subCtrl.status.router).toBe(subRouter);
      expect(subCtrl.status.exact).toBe(true);
      expect(UiView.seekParentView(subCtrl, subRouter)).toBeNull();

      // with no view on its own router, a relative target has no reference point
      const relativeHost = document.createElement('test-sref-named-host');
      relativeHost.state = '.child';

      expect(connectErrors(() => providerHost.append(relativeHost))).toEqual([
        expect.objectContaining({
          message: expect.stringContaining(
            "No reference point given for path '.child'",
          ),
        }),
      ]);
    });

    it('ignores outer parentView when <ui-view> receives an explicit .uiRouter', async () => {
      const outerRouter = track(
        createTestRouter([
          { name: 'outer', url: '/outer' },
          { name: 'outer.child', url: '/child' },
        ]),
      );

      const subRouter = track(
        createTestRouter([
          {
            name: 'sub',
            url: '/sub',
            component: () =>
              html`<div class="sub-root">
                <a id="rel-sref" ${uiSref('.leaf')}>Leaf sref</a>
                <a id="rel-href" href=${srefHref('.leaf')}>Leaf href</a>
                <test-sref-named-host
                  id="rel-ctrl"
                  state=".leaf"
                ></test-sref-named-host>
              </div>`,
          },
          { name: 'sub.leaf', url: '/leaf' },
        ]),
      );

      await routerGo(outerRouter, 'outer');
      await routerGo(subRouter, 'sub.leaf');

      const outerRouterEl = document.createElement('ui-router');
      outerRouterEl.uiRouter = outerRouter;
      const outerView = document.createElement('ui-view');
      outerRouterEl.append(outerView);
      document.body.append(outerRouterEl);
      await waitForUpdate(outerView);

      const subView = document.createElement('ui-view');
      subView.uiRouter = subRouter;
      outerView.append(subView);
      await tick(50);

      expect(subView.uiRouter).toBe(subRouter);
      expect(subView.uiViewData?.fqn).toBe('$default');
      expect(subView['parentView']).toBeNull();

      // Descendants inside subView resolve relative states against subView (on subRouter), not outerView
      expect(subView.querySelector('#rel-sref')?.getAttribute('href')).toBe(
        '#/sub/leaf',
      );
      expect(subView.querySelector('#rel-href')?.getAttribute('href')).toBe(
        '#/sub/leaf',
      );
      const relCtrl = subView.querySelector<SrefNamedHost>('#rel-ctrl')!;
      expect(relCtrl.status.router).toBe(subRouter);
      expect(relCtrl.status.exact).toBe(true);
    });
  });
});
