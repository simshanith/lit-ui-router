import { describe, it, expect, afterEach, vi } from 'vitest';
import { html, LitElement, render } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { consume, ContextProvider } from '@lit/context';

import {
  parentUiViewContext,
  requestContext,
  routerContext,
  type ParentUiView,
} from '../context.js';
import type { UIRouterLit } from '../core.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import type { UiView } from '../ui-view.js';
import '../ui-router.register.js';
import '../ui-view.register.js';
import {
  createTestRouter,
  routerGo,
  tick,
  waitForUpdate,
} from './test-utils.js';

// Browser-only: happy-dom connects a child before its parent, and skips composed retargeting at shadow roots.

@customElement('test-isolation-view-consumer')
class ParentViewConsumer extends LitElement {
  @consume({ context: parentUiViewContext })
  parentView?: ParentUiView;

  override createRenderRoot(): this {
    return this;
  }
}

/** A shadow root whose `<slot>` sits inside an outer `uiSrefActive`, with links as fallback content. */
@customElement('test-isolation-slot-host')
class SlotHost extends LitElement {
  @property({ attribute: false }) innerRouter?: UIRouterLit;

  override render() {
    return html`<div id="active" ${uiSrefActive({ activeClasses: ['active'] })}>
      <slot>
        <ui-router .uiRouter=${this.innerRouter}>
          <a id="fallback-sref" ${uiSref('shared')}>Fallback</a>
        </ui-router>
      </slot>
    </div>`;
  }
}

/** Provides a router to its light children with no `<ui-router>`. */
@customElement('test-isolation-provider')
class ProviderHost extends LitElement {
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

/** Renders a link in its own shadow root. */
@customElement('test-isolation-shadow-link')
class ShadowLink extends LitElement {
  override render() {
    return html`<a id="shadow-sref" ${uiSref('shared')}>Shadow</a>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'test-isolation-view-consumer': ParentViewConsumer;
    'test-isolation-slot-host': SlotHost;
    'test-isolation-provider': ProviderHost;
    'test-isolation-shadow-link': ShadowLink;
  }
}

describe('nested router isolation in a browser', () => {
  const disposers: Array<() => void> = [];

  const track = (router: UIRouterLit): UIRouterLit => {
    disposers.push(() => router.dispose());

    return router;
  };

  const sharedRouters = async (): Promise<[UIRouterLit, UIRouterLit]> => {
    const outer = track(createTestRouter([{ name: 'shared', url: '/shared' }]));
    const inner = track(createTestRouter([{ name: 'shared', url: '/shared' }]));
    await routerGo(outer, 'shared');
    await routerGo(inner, 'shared');

    return [outer, inner];
  };

  // a link announces its target a task after it writes its href; the container may answer a task later
  const settle = async (): Promise<void> => {
    await tick();
    await tick();
  };

  afterEach(() => {
    document.body.innerHTML = '';

    while (disposers.length) {
      disposers.pop()?.();
    }
  });

  it('blocks requestContext and @consume for parentUiViewContext above any inner <ui-view>', async () => {
    const innerRouter = track(
      createTestRouter([
        {
          name: 'inner',
          url: '/inner',
          component: () =>
            html`<div id="inside-inner-view">
              <test-isolation-view-consumer
                id="inner-consumer"
              ></test-isolation-view-consumer>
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
                <test-isolation-view-consumer
                  id="nested-consumer"
                ></test-isolation-view-consumer>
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

    const nestedConsumer = await vi.waitFor(() => {
      const consumer =
        outerView.querySelector<ParentViewConsumer>('#nested-consumer');

      expect(consumer).not.toBeNull();

      return consumer!;
    });

    const aboveInner = outerView.querySelector('#above-inner-view')!;

    await waitForUpdate(nestedConsumer);

    expect(requestContext(aboveInner, parentUiViewContext)).toBeUndefined();
    expect(nestedConsumer.parentView).toBeUndefined();

    const innerView = outerView.querySelector<UiView>('#inner-view')!;

    const innerConsumer = await vi.waitFor(() => {
      const consumer =
        innerView.querySelector<ParentViewConsumer>('#inner-consumer');

      expect(consumer).not.toBeNull();

      return consumer!;
    });

    const insideInner = innerView.querySelector('#inside-inner-view')!;

    await waitForUpdate(innerConsumer);

    expect(requestContext(insideInner, parentUiViewContext)).toBe(innerView);
    expect(innerConsumer.parentView).toBe(innerView);
  });

  it('keeps a link in a shadow root under another router from an outer container', async () => {
    const [outerRouter, innerRouter] = await sharedRouters();

    const root = document.createElement('div');
    document.body.append(root);

    render(
      html`<ui-router .uiRouter=${outerRouter}>
        <div id="active" ${uiSrefActive({ activeClasses: ['active'] })}>
          <test-isolation-provider .router=${innerRouter}>
            <test-isolation-shadow-link></test-isolation-shadow-link>
          </test-isolation-provider>
        </div>
      </ui-router>`,
      root,
    );
    const shadowLink = root.querySelector('test-isolation-shadow-link')!;
    await waitForUpdate(shadowLink);

    await expect
      .poll(() =>
        shadowLink
          .shadowRoot!.querySelector('#shadow-sref')
          ?.getAttribute('href'),
      )
      .toBe('#/shared');
    await settle();
    expect(root.querySelector('#active')!.classList.contains('active')).toBe(
      false,
    );
  });

  it('keeps a link slotted from another router from a container around the slot', async () => {
    const [outerRouter, innerRouter] = await sharedRouters();

    const root = document.createElement('div');
    document.body.append(root);

    render(
      html`<ui-router .uiRouter=${outerRouter}>
        <test-isolation-slot-host .innerRouter=${innerRouter}>
          <test-isolation-provider .router=${innerRouter}>
            <a id="slotted-sref" ${uiSref('shared')}>Slotted</a>
          </test-isolation-provider>
        </test-isolation-slot-host>
      </ui-router>`,
      root,
    );
    const slotHost = root.querySelector('test-isolation-slot-host')!;
    await waitForUpdate(slotHost);
    const active = slotHost.shadowRoot!.querySelector('#active')!;

    await expect
      .poll(() => root.querySelector('#slotted-sref')?.getAttribute('href'))
      .toBe('#/shared');
    await settle();
    expect(active.classList.contains('active')).toBe(false);
  });

  it('keeps fallback links under a nested <ui-router> from a container around the slot', async () => {
    const [outerRouter, innerRouter] = await sharedRouters();

    const root = document.createElement('div');
    document.body.append(root);

    render(
      html`<ui-router .uiRouter=${outerRouter}>
        <test-isolation-slot-host
          .innerRouter=${innerRouter}
        ></test-isolation-slot-host>
      </ui-router>`,
      root,
    );
    const slotHost = root.querySelector('test-isolation-slot-host')!;
    await waitForUpdate(slotHost);
    const active = slotHost.shadowRoot!.querySelector('#active')!;
    const fallback = slotHost.shadowRoot!.querySelector('#fallback-sref')!;

    await expect.poll(() => fallback.getAttribute('href')).toBe('#/shared');
    await settle();
    expect(active.classList.contains('active')).toBe(false);
  });
});
