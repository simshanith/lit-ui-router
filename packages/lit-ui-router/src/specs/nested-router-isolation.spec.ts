import { describe, it, expect, afterEach } from 'vitest';
import { html, LitElement, render } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { consume, ContextProvider } from '@lit/context';

import {
  parentUiViewContext,
  provideRouter,
  requestContext,
  routerContext,
  type ParentUiView,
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

@customElement('test-parent-view-consumer')
class ParentViewConsumer extends LitElement {
  @consume({ context: parentUiViewContext })
  parentView?: ParentUiView;

  override createRenderRoot(): this {
    return this;
  }
}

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
    'test-parent-view-consumer': ParentViewConsumer;
    'test-sref-container-host': SrefContainerHost;
    'test-sref-named-host': SrefNamedHost;
    'test-context-provider-host': ContextProviderHost;
  }
}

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

  describe('#2634: nested <ui-router> blocks parentUiViewContext requests', () => {
    it('blocks requestContext and @consume for parentUiViewContext above any inner <ui-view>', async () => {
      const innerRouter = track(
        createTestRouter([
          {
            name: 'inner',
            url: '/inner',
            component: () =>
              html`<div id="inside-inner-view">
                <test-parent-view-consumer
                  id="inner-consumer"
                ></test-parent-view-consumer>
              </div>`,
          },
        ]),
      );

      const outerRouter = track(
        createTestRouter([
          {
            name: 'outer',
            url: '/outer',
            component: () =>
              html`<ui-router .uiRouter=${innerRouter}>
                <div id="above-inner-view">
                  <test-parent-view-consumer
                    id="nested-consumer"
                  ></test-parent-view-consumer>
                </div>
                <ui-view id="inner-view"></ui-view>
              </ui-router>`,
          },
        ]),
      );

      await routerGo(outerRouter, 'outer');
      await routerGo(innerRouter, 'inner');

      const outerRouterEl = document.createElement('ui-router');
      outerRouterEl.uiRouter = outerRouter;
      const outerView = document.createElement('ui-view');
      outerRouterEl.append(outerView);
      document.body.append(outerRouterEl);

      await tick(50);

      const aboveInner = outerView.querySelector('#above-inner-view')!;

      const nestedConsumer =
        outerView.querySelector<ParentViewConsumer>('#nested-consumer')!;

      await waitForUpdate(nestedConsumer);

      // Identical to a root <ui-router>: no parent view
      expect(requestContext(aboveInner, parentUiViewContext)).toBeUndefined();
      expect(nestedConsumer.parentView).toBeUndefined();

      // Inside an inner <ui-view>, parentUiViewContext resolves to that inner view
      const innerView = outerView.querySelector<UiView>('#inner-view')!;
      const insideInner = innerView.querySelector('#inside-inner-view')!;

      const innerConsumer =
        innerView.querySelector<ParentViewConsumer>('#inner-consumer')!;

      await waitForUpdate(innerConsumer);

      expect(requestContext(insideInner, parentUiViewContext)).toBe(innerView);
      expect(innerConsumer.parentView).toBe(innerView);
    });
  });

  describe('#2635: sub-router without <ui-router> inside an outer <ui-view>', () => {
    it('isolates via provideRouter() and restores bubbling when uninstalled', async () => {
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

      const subRoot = document.createElement('div');
      const uninstall = provideRouter(subRoot, subRouter);
      disposers.push(uninstall);
      outerView.append(subRoot);

      const outerCtrl = document.createElement('test-sref-container-host');
      outerView.append(outerCtrl);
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

      // Isolation boundary: parentUiViewContext and ui-view-context stopped
      expect(requestContext(subRoot, parentUiViewContext)).toBeUndefined();
      expect(UiView.seekParentView(subRoot)).toBeNull();

      // Inner <ui-view> roots on subRouter, not outerView
      expect(subView.uiRouter).toBe(subRouter);
      expect(subView.uiViewData?.fqn).toBe('$default');
      expect(subView.querySelector('.sub-content')?.textContent).toBe('Sub');

      // Inner links resolve against subRouter and do not bubble to outerCtrl
      expect(subRoot.querySelector('#sub-sref')?.getAttribute('href')).toBe(
        '#/sub',
      );
      expect(subRoot.querySelector('#sub-href')?.getAttribute('href')).toBe(
        '#/sub',
      );
      expect(outerCtrl.status.targetStates).toEqual([]);

      // Inner SrefStatusController uses subRouter and ignores outerView
      expect(subCtrl.status.router).toBe(subRouter);
      expect(subCtrl.status.exact).toBe(true);

      // Disposer cleans up isolation listeners
      uninstall();
      expect(requestContext(subRoot, parentUiViewContext)).toBe(outerView);
      expect(UiView.seekParentView(subRoot)).toBe(outerView);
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

      // A relative SrefStatusController under ContextProvider treats itself as root (throws in core rather than inheriting outerView)
      const relativeHost = document.createElement('test-sref-named-host');
      relativeHost.state = '.child';
      expect(() => providerHost.append(relativeHost)).toThrow(
        "No reference point given for path '.child'",
      );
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
