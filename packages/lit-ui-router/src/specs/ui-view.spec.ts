import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { html, LitElement, nothing, render } from 'lit';
import type { PropertyValues } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { cache } from 'lit/directives/cache.js';
import { until } from 'lit/directives/until.js';
import { ActiveUIView, Transition, type RawParams } from '@uirouter/core';

import { UiView } from '../ui-view.js';
import {
  ContextRequestEvent,
  parentUiViewContext,
  provideRouter,
  requestContext,
  routerContext,
} from '../context.js';
import type { ParentUiView } from '../context.js';
import '../ui-view.register.js';
import { UIRouterLitElement } from '../ui-router.js';
import type { UiViewContextEvent } from '../events.js';
import { UIRouterLit } from '../core.js';
import {
  UIViewInjectedProps,
  LitStateDeclaration,
  UiOnParamsChanged,
  UiOnExit,
} from '../interface.js';
import {
  createTestRouter,
  defer,
  mountElementInRouter,
  tick,
  waitForUpdate,
  routerGo,
} from './test-utils.js';

// Module-scope fixtures delegate to these handles, reassigned per test so each
// test keeps its own spy/state.
let canExit: UiOnExit['uiCanExit'];

let paramsChanged: UiOnParamsChanged['uiOnParamsChanged'];

let receiveParams: UiOnParamsChanged['uiOnParamsChanged'];

@customElement('test-exit-component')
class TestExitComponent extends LitElement implements UiOnExit {
  uiCanExit = (trans?: Transition) => canExit(trans);
  render() {
    return html`<div>Exit Component</div>`;
  }
}

@customElement('test-block-exit-component')
class TestBlockExitComponent extends LitElement implements UiOnExit {
  uiCanExit() {
    return false;
  }
  render() {
    return html`<div>Block Exit</div>`;
  }
}

@customElement('test-params-component')
class TestParamsComponent extends LitElement implements UiOnParamsChanged {
  uiOnParamsChanged(
    ...args: Parameters<UiOnParamsChanged['uiOnParamsChanged']>
  ) {
    paramsChanged(...args);
  }
  render() {
    return html`<div>Params Component</div>`;
  }
}

/** Instance/connection counters, reset per test by `resetCounts`. */
const counts: Record<
  string,
  { constructed: number; connected: number; disconnected: number }
> = {};

function countsFor(tag: string) {
  return (counts[tag] ??= { constructed: 0, connected: 0, disconnected: 0 });
}

function resetCounts() {
  for (const key of Object.keys(counts)) delete counts[key];
}

/** Base fixture that records its own lifecycle, so specs can assert churn. */
interface CountedElement {
  constructor: typeof CountedElement;
}

class CountedElement extends LitElement {
  static tag = 'counted-element';
  declare _uiViewProps?: UIViewInjectedProps;

  constructor() {
    super();
    countsFor(this.constructor.tag).constructed++;
  }

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    countsFor(this.constructor.tag).connected++;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    countsFor(this.constructor.tag).disconnected++;
  }
}

@customElement('test-retained-shell')
class TestRetainedShell extends CountedElement {
  static tag = 'test-retained-shell';
  render() {
    return html`<div class="shell"><ui-view></ui-view></div>`;
  }
}

@customElement('test-retained-leaf')
class TestRetainedLeaf extends CountedElement implements UiOnParamsChanged {
  static tag = 'test-retained-leaf';
  @state() starId = '';
  readonly propsSeen: (UIViewInjectedProps | undefined)[] = [];

  uiOnParamsChanged(params: RawParams) {
    if (params.starId !== undefined) {
      this.starId = params.starId;
    }
  }

  render() {
    this.propsSeen.push(this._uiViewProps);

    return html`<div class="leaf">${this.starId}</div>`;
  }
}

/** Mirrors two params, so a replay that diffs against the wrong transition drops one. */
@customElement('test-pair-leaf')
class TestPairLeaf extends CountedElement implements UiOnParamsChanged {
  static tag = 'test-pair-leaf';
  @state() a?: string;
  @state() b?: string;
  readonly reported: string[][] = [];

  uiOnParamsChanged(params: RawParams) {
    this.reported.push(Object.keys(params));

    if ('a' in params) this.a = params.a;

    if ('b' in params) this.b = params.b;
  }

  render() {
    return html`<div class="pair">${this.a}/${this.b}</div>`;
  }
}

@customElement('test-retained-other')
class TestRetainedOther extends CountedElement {
  static tag = 'test-retained-other';
  render() {
    return html`<div class="other">Other</div>`;
  }
}

@customElement('test-sticky-component')
class TestStickyComponent extends CountedElement {
  static tag = 'test-sticky-component';
  static sticky = true;
  render() {
    return html`<div class="sticky">Sticky</div>`;
  }
}

/** Nests its view in a shadow root, where light-DOM containment cannot see it. */
@customElement('test-shadow-shell')
class TestShadowShell extends LitElement {
  render() {
    return html`<ui-view></ui-view>`;
  }
}

/** What the document held when an outgoing leaf left it; reassigned per test. */
let onLeafLeaving: (leaving: Element) => void;

@customElement('test-swap-from')
class TestSwapFrom extends CountedElement {
  static tag = 'test-swap-from';
  disconnectedCallback() {
    super.disconnectedCallback();
    onLeafLeaving(this);
  }
  render() {
    return html`<div class="from">From</div>`;
  }
}

/** Declines its updates while set, so its first update waits on the spec. */
let swapToHeld = false;

@customElement('test-swap-to')
class TestSwapTo extends CountedElement {
  static tag = 'test-swap-to';
  protected shouldUpdate(): boolean {
    return !swapToHeld;
  }
  render() {
    return html`<div class="to">To</div>`;
  }
}

/** Holds `updateComplete` open past its first update until the spec releases it. */
let slowGate: Promise<void> = Promise.resolve();

@customElement('test-swap-slow')
class TestSwapSlow extends CountedElement {
  static tag = 'test-swap-slow';
  protected async getUpdateComplete(): Promise<boolean> {
    const complete = await super.getUpdateComplete();
    await slowGate;

    return complete;
  }
  render() {
    return html`<div class="slow">Slow</div>`;
  }
}

@customElement('test-params-receive-component')
class TestParamsReceiveComponent
  extends LitElement
  implements UiOnParamsChanged
{
  uiOnParamsChanged(
    ...args: Parameters<UiOnParamsChanged['uiOnParamsChanged']>
  ) {
    receiveParams(...args);
  }
  render() {
    return html`<div>Params Component</div>`;
  }
}

/** Authors the fallback from an enclosing lit template, so the nodes are a TemplateInstance's own: a `<slot>` plus a live binding. */
@customElement('test-fallback-host')
class TestFallbackHost extends LitElement {
  @state() label = 'first';
  render() {
    return html`<ui-view
      ><slot></slot>
      <p class="fallback">${this.label}</p></ui-view
    >`;
  }
}

/**
 * The hooks a subclass that fills the element itself overrides: no capture at
 * connect, and the capture taken in place on the first update instead.
 */
class TestInPlaceView extends UiView {
  protected override captureContent(): void {}

  protected override willUpdate(changed: PropertyValues<this>): void {
    this.captureContentInPlace();
    super.willUpdate(changed);
  }
}

customElements.define('test-in-place-view', TestInPlaceView);

declare global {
  interface HTMLElementTagNameMap {
    'test-in-place-view': TestInPlaceView;
    'test-fallback-host': TestFallbackHost;
    'test-exit-component': TestExitComponent;
    'test-block-exit-component': TestBlockExitComponent;
    'test-params-component': TestParamsComponent;
    'test-params-receive-component': TestParamsReceiveComponent;
    'test-retained-shell': TestRetainedShell;
    'test-retained-leaf': TestRetainedLeaf;
    'test-pair-leaf': TestPairLeaf;
    'test-retained-other': TestRetainedOther;
    'test-sticky-component': TestStickyComponent;
    'test-shadow-shell': TestShadowShell;
    'test-swap-from': TestSwapFrom;
    'test-swap-to': TestSwapTo;
    'test-swap-slow': TestSwapSlow;
  }
}

describe('UiView', () => {
  let container: HTMLElement;
  let router: UIRouterLit;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    // Fresh, inert defaults so no handle leaks between tests.
    canExit = () => true;
    paramsChanged = () => {};

    receiveParams = () => {};

    onLeafLeaving = () => {};

    swapToHeld = false;

    slowGate = Promise.resolve();

    resetCounts();
  });

  afterEach(() => {
    container.remove();
  });

  // A render's nodes between the part markers that render wrote, opaque to core.
  const heldMarkup =
    '<!--lit-part vXOrb1NPBFc=-->' +
    '<div class="wrap"><p class="held">held</p></div>' +
    '<ui-view><p class="nested">nested</p></ui-view>' +
    '<!--/lit-part-->';

  const homeStates: LitStateDeclaration[] = [
    {
      name: 'home',
      url: '/home',
      component: () => html`<div class="home-content">Home</div>`,
    },
  ];

  async function setupRouter(
    states: LitStateDeclaration[],
    options: { configure?: (uiView: UiView) => void; start?: boolean } = {},
  ): Promise<{ uiRouter: UIRouterLitElement; uiView: UiView }> {
    router = createTestRouter(states);

    const uiView = document.createElement('ui-view');
    options.configure?.(uiView);

    const { uiRouterEl: uiRouter } = await mountElementInRouter(
      uiView,
      router,
      container,
    );

    if (options.start !== false) {
      router.start();
      await tick();
    }

    return { uiRouter, uiView };
  }

  describe('initialization', () => {
    it('should be defined as a custom element', () => {
      expect(customElements.get('ui-view')).toBe(UiView);
    });

    // The @lit-labs/ssr DOM shim has no `createDocumentFragment` and never connects (#803).
    it('should construct and render before connection without a fragment API', () => {
      const createFragment = vi
        .spyOn(document, 'createDocumentFragment')
        .mockImplementation(() => {
          throw new TypeError(
            'document.createDocumentFragment is not a function',
          );
        });

      try {
        const uiView = document.createElement('ui-view');
        const result = uiView.render();

        expect(createFragment).not.toHaveBeenCalled();
        expect(result).toMatchObject({ strings: ['<slot></slot>'] });
      } finally {
        createFragment.mockRestore();
      }
    });

    it('should render without router context', async () => {
      // no ancestor provider, so this trips the dev-mode missing-router warning
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const uiView = document.createElement('ui-view');
      container.appendChild(uiView);
      await waitForUpdate(uiView);

      expect(uiView).toBeInstanceOf(UiView);
      warn.mockRestore();
    });

    it('should seek router from ancestor', async () => {
      const states: LitStateDeclaration[] = [
        { name: 'home', url: '/home', component: () => html`<div>Home</div>` },
      ];

      const { uiView } = await setupRouter(states);

      expect(uiView.uiRouter).toBe(router);
    });
  });

  describe('default view name', () => {
    it('should use $default as name when not specified', async () => {
      const states: LitStateDeclaration[] = [
        { name: 'home', url: '/home', component: () => html`<div>Home</div>` },
      ];

      await setupRouter(states);

      expect(router.viewService.available()).toContain('$default');
    });

    it('should use provided name attribute', async () => {
      const { uiView } = await setupRouter(
        [
          {
            name: 'home',
            url: '/home',
            views: {
              sidebar: { component: () => html`<div>Sidebar</div>` },
            },
          },
        ],
        {
          configure: (el) => el.setAttribute('name', 'sidebar'),
          start: false,
        },
      );

      expect(uiView.name).toBe('sidebar');
    });
  });

  describe('component rendering', () => {
    it('should render component when state is active', async () => {
      const states: LitStateDeclaration[] = [
        {
          name: 'home',
          url: '/home',
          component: () => html`<div class="home-content">Home Content</div>`,
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'home');
      await waitForUpdate(uiView);

      expect(uiView).toEqualDom(
        '<ui-view><div class="home-content" routed="">Home Content</div></ui-view>',
      );
    });

    it('should pass router prop to component', async () => {
      let receivedProps: UIViewInjectedProps | undefined;

      const states: LitStateDeclaration[] = [
        {
          name: 'home',
          url: '/home',
          component: (props) => {
            receivedProps = props;

            return html`<div>Home</div>`;
          },
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'home');
      await waitForUpdate(uiView);

      expect(receivedProps?.router).toBe(router);
    });

    it('should pass transition prop to component', async () => {
      let receivedProps: UIViewInjectedProps | undefined;

      const states: LitStateDeclaration[] = [
        {
          name: 'home',
          url: '/home',
          component: (props) => {
            receivedProps = props;

            return html`<div>Home</div>`;
          },
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'home');
      await waitForUpdate(uiView);

      expect(receivedProps?.transition).toBeInstanceOf(Transition);
    });

    it('should pass resolves to component', async () => {
      let receivedProps: UIViewInjectedProps | undefined;

      const states: LitStateDeclaration[] = [
        {
          name: 'home',
          url: '/home',
          resolve: [
            {
              token: 'data',
              resolveFn: () => ({ message: 'Hello' }),
            },
          ],
          component: (props) => {
            receivedProps = props;

            return html`<div>Home</div>`;
          },
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'home');
      await waitForUpdate(uiView);

      expect(receivedProps?.resolves?.data).toEqual({ message: 'Hello' });
    });

    it('should pass a NOWAIT resolve as its promise on the first render', async () => {
      const pending = defer<string>();
      const received: UIViewInjectedProps[] = [];

      const states: LitStateDeclaration[] = [
        {
          name: 'home',
          url: '/home',
          resolve: [
            {
              token: 'slow',
              resolveFn: () => pending.promise,
              policy: { async: 'NOWAIT' },
            },
          ],
          component: (props) => {
            received.push(props);

            return html`<div>Home</div>`;
          },
        },
      ];

      const { uiView } = await setupRouter(states);

      // The transition lands with the resolve still pending.
      await routerGo(router, 'home');
      await waitForUpdate(uiView);

      const slow: unknown = received[0]?.resolves.slow;

      expect(slow).toBeInstanceOf(Promise);

      pending.resolve('done');

      await expect(slow).resolves.toBe('done');
    });

    it('should wait for a WAIT resolve and pass its value', async () => {
      const pending = defer<string>();
      let receivedProps: UIViewInjectedProps | undefined;

      const states: LitStateDeclaration[] = [
        {
          name: 'home',
          url: '/home',
          resolve: [
            {
              token: 'slow',
              resolveFn: () => pending.promise,
              policy: { async: 'WAIT' },
            },
          ],
          component: (props) => {
            receivedProps = props;

            return html`<div>Home</div>`;
          },
        },
      ];

      const { uiView } = await setupRouter(states);

      const landed = routerGo(router, 'home');
      await tick();

      expect(receivedProps).toBeUndefined();

      pending.resolve('done');
      await landed;
      await waitForUpdate(uiView);

      expect(receivedProps?.resolves.slow).toBe('done');
    });

    it('should leave out a resolve that has not settled and is not NOWAIT', async () => {
      let receivedProps: UIViewInjectedProps | undefined;

      const states: LitStateDeclaration[] = [
        {
          name: 'home',
          url: '/home',
          component: (props) => {
            receivedProps = props;

            return html`<div>Home</div>`;
          },
        },
      ];

      const { uiView } = await setupRouter(states, { start: false });

      // Added after every resolve hook has run, so nothing resolves it before the view renders.
      router.transitionService.onSuccess(
        {},
        (trans) => {
          trans.addResolvable(
            { token: 'late', resolveFn: () => 'late', deps: [] },
            'home',
          );
        },
        { priority: 10 },
      );

      router.start();
      await routerGo(router, 'home');
      await waitForUpdate(uiView);

      expect(receivedProps).toBeDefined();
      expect(receivedProps?.resolves).not.toHaveProperty('late');
    });

    it('should clear component when navigating away', async () => {
      const states: LitStateDeclaration[] = [
        {
          name: 'home',
          url: '/home',
          component: () => html`<div class="home">Home</div>`,
        },
        {
          name: 'about',
          url: '/about',
          component: () => html`<div class="about">About</div>`,
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'home');
      await waitForUpdate(uiView);
      expect(uiView).toEqualDom(
        '<ui-view><div class="home" routed="">Home</div></ui-view>',
      );

      await routerGo(router, 'about');
      await waitForUpdate(uiView);
      expect(uiView).toEqualDom(
        '<ui-view><div class="about" routed="">About</div></ui-view>',
      );
    });
  });

  describe('nested views', () => {
    it('should render nested views', async () => {
      const states: LitStateDeclaration[] = [
        {
          name: 'parent',
          url: '/parent',
          component: () =>
            html`<div class="parent">Parent<ui-view></ui-view></div>`,
        },
        {
          name: 'parent.child',
          url: '/child',
          component: () => html`<div class="child">Child</div>`,
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'parent.child');
      await tick(50);

      expect(uiView).toMatchInlineSnapshot(`
        <ui-view>
          <div class="parent" routed="">
            Parent
            <ui-view>
              <div class="child" routed="">
                Child
              </div>
            </ui-view>
          </div>
        </ui-view>
      `);
    });

    it('should track parent-child view relationship', async () => {
      const states: LitStateDeclaration[] = [
        {
          name: 'parent',
          url: '/parent',
          component: () =>
            html`<div class="parent">
              Parent<ui-view name="nested"></ui-view>
            </div>`,
        },
        {
          name: 'parent.child',
          url: '/child',
          views: {
            'nested@parent': { component: () => html`<div>Nested</div>` },
          },
        },
      ];

      await setupRouter(states);

      await routerGo(router, 'parent.child');
      await tick(50);

      // Verify nested view is properly registered
      const views = router.viewService['_uiViews'];

      const nestedView = views.find(
        (v: { name: string }) => v.name === 'nested',
      );

      expect(nestedView).toBeDefined();
    });

    it('should fill a nested view for the second of two states sharing a template', async () => {
      const layout = () =>
        html`<section class="layout"><ui-view></ui-view></section>`;

      const { uiView } = await setupRouter([
        { name: 'admin', url: '/admin', component: layout },
        {
          name: 'admin.users',
          url: '/users',
          component: () => html`<p class="users">Users</p>`,
        },
        { name: 'settings', url: '/settings', component: layout },
        {
          name: 'settings.profile',
          url: '/profile',
          component: () => html`<p class="profile">Profile</p>`,
        },
      ]);

      await routerGo(router, 'admin.users');
      await tick(20);
      expect(uiView.querySelector('.users')).not.toBeNull();

      await routerGo(router, 'settings.profile');
      await tick(20);

      expect(uiView.querySelector('.profile')).not.toBeNull();
    });
  });

  describe('fallback content', () => {
    it('should render slot content when no component is active', async () => {
      const { uiView } = await setupRouter([], {
        configure: (el) => {
          el.innerHTML = '<div class="fallback">Loading...</div>';
        },
        start: false,
      });

      expect(uiView).toEqualDom(
        '<ui-view><div class="fallback">Loading...</div></ui-view>',
      );
    });

    it('should capture authored hold content when the attribute is absent', async () => {
      const { uiView } = await setupRouter([], {
        configure: (el) => {
          el.innerHTML = '<p class="hold">hold</p>';
        },
        start: false,
      });

      // Taken as the fallback set: the authored <p> stands in the light DOM as
      // itself, past the render's markers, and the hold render adds nothing over it.
      expect(uiView.render()).toBe(nothing);
      expect(uiView.querySelectorAll('p.hold')).toHaveLength(1);
      expect(uiView.firstElementChild!.className).toBe('hold');
    });
  });

  describe('uiCanExit hook', () => {
    it('should call uiCanExit on component before exiting', async () => {
      const uiCanExitSpy = vi.fn().mockReturnValue(true);
      canExit = uiCanExitSpy;

      const states: LitStateDeclaration[] = [
        {
          name: 'home',
          url: '/home',
          component: TestExitComponent,
        },
        {
          name: 'about',
          url: '/about',
          component: () => html`<div>About</div>`,
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'home');
      await waitForUpdate(uiView);
      await tick(50);

      await routerGo(router, 'about');
      await tick(50);

      expect(uiCanExitSpy).toHaveBeenCalled();
    });

    it('should prevent navigation when uiCanExit returns false', async () => {
      const states: LitStateDeclaration[] = [
        {
          name: 'home',
          url: '/home',
          component: TestBlockExitComponent,
        },
        {
          name: 'about',
          url: '/about',
          component: () => html`<div>About</div>`,
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'home');
      await waitForUpdate(uiView);
      await tick(50);

      try {
        await router.stateService.go('about');
      } catch {
        // Transition rejected
      }

      await tick(50);

      // Should still be on home
      expect(router.globals.current.name).toBe('home');
    });
  });

  describe('uiOnParamsChanged hook', () => {
    it('should call uiOnParamsChanged when params change', async () => {
      const onParamsChangedSpy = vi.fn();
      paramsChanged = onParamsChangedSpy;

      const states: LitStateDeclaration[] = [
        {
          name: 'user',
          url: '/user/:id',
          params: {
            id: { dynamic: true },
          },
          component: TestParamsComponent,
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'user', { id: '1' });
      await waitForUpdate(uiView);
      await tick(50);

      await routerGo(router, 'user', { id: '2' });
      await tick(50);

      expect(onParamsChangedSpy).toHaveBeenCalled();
    });

    it('should pass changed params to uiOnParamsChanged', async () => {
      let receivedParams: RawParams | undefined;
      receiveParams = (newParams) => {
        receivedParams = newParams;
      };

      const states: LitStateDeclaration[] = [
        {
          name: 'user',
          url: '/user/:id',
          params: {
            id: { dynamic: true },
          },
          component: TestParamsReceiveComponent,
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'user', { id: '1' });
      await waitForUpdate(uiView);
      await tick(50);

      await routerGo(router, 'user', { id: '2' });
      await tick(50);

      expect(receivedParams).toBeDefined();
      expect(receivedParams?.id).toBe('2');
    });
  });

  describe('cleanup', () => {
    it('should deregister view on disconnect', async () => {
      const states: LitStateDeclaration[] = [
        { name: 'home', url: '/home', component: () => html`<div>Home</div>` },
      ];

      const { uiView } = await setupRouter(states);

      const initialViewCount = router.viewService['_uiViews'].length;

      uiView.remove();
      await tick();

      const afterViewCount = router.viewService['_uiViews'].length;
      expect(afterViewCount).toBeLessThan(initialViewCount);
    });

    it('should deregister transition hooks on disconnect', async () => {
      const states: LitStateDeclaration[] = [
        { name: 'home', url: '/home', component: () => html`<div>Home</div>` },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'home');
      await waitForUpdate(uiView);

      // Get initial hook count
      const initialHookCount =
        router.transitionService.getHooks('onBefore').length;

      uiView.remove();
      await tick();

      const afterHookCount =
        router.transitionService.getHooks('onBefore').length;

      expect(afterHookCount).toBeLessThan(initialHookCount);
    });

    it('registers nothing when a controller detaches it on connect', () => {
      router = createTestRouter(homeStates);
      const before = router.transitionService.getHooks('onBefore').length;
      const uiView = document.createElement('ui-view');
      uiView.uiRouter = router;
      let detached = false;

      uiView.addController({
        hostConnected() {
          if (!detached) {
            detached = true;
            uiView.remove();
          }
        },
      });

      container.appendChild(uiView);

      expect(uiView.isConnected).toBe(false);
      expect(router.viewService.available()).toEqual([]);
      expect(router.transitionService.getHooks('onBefore')).toHaveLength(
        before,
      );
    });
  });

  // A re-attached ancestor runs `connectedCallback` again on views that have
  // already rendered: lit's own nodes and part markers are not hold content.
  describe('reconnecting a rendered view', () => {
    const reconnectStates: LitStateDeclaration[] = [
      {
        name: 'home',
        url: '/home',
        component: () => html`<div class="home">Home</div>`,
      },
      {
        name: 'about',
        url: '/about',
        component: () => html`<div class="about">About</div>`,
      },
      { name: 'blank', url: '/blank' },
    ];

    const homeView =
      '<ui-view><div class="home" routed="">Home</div></ui-view>';

    it('should keep rendering its state after its router is re-attached', async () => {
      const { uiRouter, uiView } = await setupRouter(reconnectStates);

      await routerGo(router, 'home');
      await waitForUpdate(uiView);
      expect(uiView).toEqualDom(homeView);

      uiRouter.remove();
      await tick();
      container.appendChild(uiRouter);
      await waitForUpdate(uiView);

      expect(uiView).toEqualDom(homeView);

      await routerGo(router, 'about');
      await waitForUpdate(uiView);
      expect(uiView).toEqualDom(
        '<ui-view><div class="about" routed="">About</div></ui-view>',
      );
    });

    it('should replay the hold content captured at first connect after a reconnect', async () => {
      const { uiRouter, uiView } = await setupRouter(reconnectStates, {
        configure: (el) => {
          el.innerHTML = '<p class="hold">hold</p>';
        },
      });

      await routerGo(router, 'home');
      await waitForUpdate(uiView);
      expect(uiView.querySelector('p.hold')).toBeNull();

      uiRouter.remove();
      await tick();
      container.appendChild(uiRouter);
      await waitForUpdate(uiView);

      await routerGo(router, 'blank');
      await waitForUpdate(uiView);

      expect(uiView).toEqualDom('<ui-view><p class="hold">hold</p></ui-view>');
    });

    it('should keep its class component element after its router is re-attached', async () => {
      const { uiRouter, uiView } = await setupRouter([
        { name: 'leaf', url: '/leaf', component: TestRetainedLeaf },
      ]);

      await routerGo(router, 'leaf');
      await waitForUpdate(uiView);
      const leaf = uiView.routedElement;
      expect(leaf).toBeInstanceOf(TestRetainedLeaf);
      expect(uiView.state.name).toBe('leaf');

      uiRouter.remove();
      await tick();
      container.appendChild(uiRouter);
      await waitForUpdate(uiView);
      await tick();

      expect(uiView.routedElement).toBe(leaf);
      expect(countsFor('test-retained-leaf').constructed).toBe(1);
    });
  });

  describe('seekParentView static method', () => {
    it('should find parent ui-view', async () => {
      const states: LitStateDeclaration[] = [
        {
          name: 'parent',
          url: '/parent',
          component: () => html`<div class="parent"><ui-view></ui-view></div>`,
        },
        {
          name: 'parent.child',
          url: '/child',
          component: () => html`<div class="child">Child</div>`,
        },
      ];

      const { uiView } = await setupRouter(states);

      await routerGo(router, 'parent.child');
      await tick(50);

      const nestedView = uiView.querySelector('ui-view');

      if (nestedView) {
        const parentView = UiView.seekParentView(nestedView);
        expect(parentView).toBe(uiView);
      }
    });

    it('should return null when no parent view exists', async () => {
      const states: LitStateDeclaration[] = [
        { name: 'home', url: '/home', component: () => html`<div>Home</div>` },
      ];

      await setupRouter(states);

      const orphan = document.createElement('div');
      container.appendChild(orphan);

      const parentView = UiView.seekParentView(orphan);
      expect(parentView).toBeNull();
    });
  });
  describe('re-registration while detached', () => {
    const detachedStates: LitStateDeclaration[] = [
      {
        name: 'galaxy',
        url: '/galaxy',
        component: () => html`<div class="shell"><ui-view></ui-view></div>`,
      },
      {
        name: 'galaxy.star',
        url: '/star',
        component: () => html`<div class="star">Star</div>`,
      },
    ];

    /** An outer view rendering a state whose component nests a second `<ui-view>`. */
    async function mountNested() {
      const { uiRouter, uiView } = await setupRouter(detachedStates);
      await routerGo(router, 'galaxy.star');
      await tick(50);

      const nested = uiView.querySelector('ui-view')!;
      expect(nested).toBeTruthy();
      expect(nested['_uiViewData'].fqn).toBe('$default.$default');
      expect(nested.uiViewData).toBe(nested['_uiViewData']);

      return { uiRouter, uiView, nested };
    }

    function registeredIds(target: UIRouterLit) {
      return target.viewService['_uiViews'].map(
        (view: ActiveUIView) => view.id,
      );
    }

    /** The re-seek hook's own path: a real router the app assigned replaces the one the view sought. */
    function adoptUpgraded(view: UiView, upgraded: UIRouterLit) {
      view.uiRouter = upgraded;
      // oxlint-disable-next-line typescript/dot-notation -- the hook is protected; bracket access keeps it type-checked
      view['adoptProvidedRouter']();
    }

    it('should not re-register a detached nested view at the root context', async () => {
      const { uiRouter, uiView, nested } = await mountNested();
      const upgraded = createTestRouter(detachedStates);

      uiRouter.remove();
      await tick();
      adoptUpgraded(nested, upgraded);

      expect(nested['_uiViewData'].fqn).toBe('$default.$default');
      expect(nested['parentView']).toBe(uiView);
      expect(registeredIds(upgraded)).not.toContain(nested['viewId']);
    });

    it('should re-register with the parent found once the subtree re-attaches', async () => {
      const { uiView, nested } = await mountNested();
      const shell = uiView.querySelector('.shell')!;
      const upgraded = createTestRouter(detachedStates);

      shell.remove();
      await tick();
      expect(registeredIds(router)).not.toContain(nested['viewId']);

      uiView.appendChild(shell);
      await tick();

      expect(nested['_uiViewData'].fqn).toBe('$default.$default');
      expect(nested['parentView']).toBe(uiView);
      expect(registeredIds(router)).toContain(nested['viewId']);

      // Connected, the upgraded router is adopted: same parent, same fqn, registered on the new router.
      uiView.uiRouter = upgraded;
      adoptUpgraded(nested, upgraded);

      expect(nested['_uiViewData'].fqn).toBe('$default.$default');
      expect(nested['parentView']).toBe(uiView);
      expect(registeredIds(upgraded)).toContain(nested['viewId']);
    });
  });
  describe('missing <ui-router> ancestor', () => {
    it('should warn once when a view updates with no router', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        const uiView = document.createElement('ui-view');
        uiView.textContent = 'fallback';
        container.appendChild(uiView);
        await waitForUpdate(uiView);

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0]?.[0]).toBe(
          'lit-ui-router: <ui-view> found no <ui-router> ancestor, so it ' +
            'will never render a routed view. Wrap this subtree in ' +
            '<ui-router>, or pass a router explicitly.',
        );

        // the no-op is unchanged: still a UiView, still no throw
        expect(uiView).toBeInstanceOf(UiView);

        // and a further update does not repeat itself: `firstUpdated` runs
        // once, and the shared WeakSet backstops it
        uiView.requestUpdate();
        await waitForUpdate(uiView);
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        warn.mockRestore();
      }
    });

    it('should stay silent outside lit dev mode', async () => {
      // ReactiveElement.enableWarning exists only in lit's development build,
      // which is what production consumers resolve away from
      const enableWarning = UIRouterLitElement.enableWarning;
      UIRouterLitElement.enableWarning = undefined;
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        const uiView = document.createElement('ui-view');
        container.appendChild(uiView);
        await waitForUpdate(uiView);

        expect(warn).not.toHaveBeenCalled();
        // only the warning is gated, never the behaviour
        expect(uiView).toBeInstanceOf(UiView);
      } finally {
        warn.mockRestore();
        UIRouterLitElement.enableWarning = enableWarning;
      }
    });

    it('should confirm the specs run against lit dev mode', () => {
      // the guard above is only meaningful if the suite sees dev lit; without
      // this, every warning spec could pass vacuously
      expect(UIRouterLitElement.enableWarning).toBeTypeOf('function');
    });

    it('should not warn when a router ancestor is present', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        const { uiView } = await setupRouter([
          {
            name: 'home',
            url: '/home',
            component: () => html`<div>Home</div>`,
          },
        ]);

        await routerGo(router, 'home');

        expect(uiView.uiRouter).toBe(router);
        expect(warn).not.toHaveBeenCalled();
      } finally {
        warn.mockRestore();
      }
    });
  });
  // https://github.com/simshanith/lit-ui-router/issues/723
  describe('routed element identity', () => {
    const nestedStates: LitStateDeclaration[] = [
      { name: 'galaxy', url: '/galaxy', component: TestRetainedShell },
      {
        name: 'galaxy.star',
        url: '/star/:starId',
        component: TestRetainedLeaf,
      },
      { name: 'other', url: '/other', component: TestRetainedOther },
    ];

    // A dynamic param leaves the state in `retained`, which is the case this
    // gate is about. A non-dynamic param re-enters the state, and rebuilding
    // the element there is correct — see the nested spec below.
    const dynamicStar: LitStateDeclaration = {
      name: 'star',
      url: '/star/:starId',
      params: { starId: { dynamic: true } },
      component: TestRetainedLeaf,
    };

    it('should keep the same element when only params change', async () => {
      const { uiView } = await setupRouter([dynamicStar]);

      await routerGo(router, 'star', { starId: 'sun' });
      const first = uiView.firstElementChild;
      expect(first).toBeInstanceOf(TestRetainedLeaf);

      await routerGo(router, 'star', { starId: 'rigel' });

      expect(uiView.firstElementChild).toBe(first);
      expect(countsFor('test-retained-leaf').constructed).toBe(1);
      expect(countsFor('test-retained-leaf').disconnected).toBe(0);
    });

    it('should deliver fresh props and params to the retained element', async () => {
      const { uiView } = await setupRouter([dynamicStar]);

      await routerGo(router, 'star', { starId: 'sun' });
      // SAFETY: the 'star' state renders a TestRetainedLeaf as the view's child
      const leaf = uiView.firstElementChild as TestRetainedLeaf;
      const firstProps = leaf._uiViewProps;
      expect(firstProps?.router).toBe(router);

      await routerGo(router, 'star', { starId: 'rigel' });
      await waitForUpdate(leaf);

      // Same element, new props object, and `uiOnParamsChanged` observed on the
      // instance that held the previous params — which only reuse makes true.
      expect(uiView.firstElementChild).toBe(leaf);
      expect(leaf._uiViewProps).not.toBe(firstProps);
      expect(leaf._uiViewProps?.router).toBe(router);
      expect(leaf.starId).toBe('rigel');
      expect(leaf).toEqualDom(
        '<test-retained-leaf routed=""><div class="leaf">rigel</div></test-retained-leaf>',
      );
      expect(leaf.propsSeen.length).toBeGreaterThan(1);
    });

    it('should not rebuild a retained parent when a child param changes', async () => {
      const { uiView } = await setupRouter(nestedStates);

      await routerGo(router, 'galaxy.star', { starId: 'sun' });
      // SAFETY: the 'galaxy' state renders a TestRetainedShell as the view's child
      const shell = uiView.firstElementChild as TestRetainedShell;
      expect(shell).toBeInstanceOf(TestRetainedShell);
      const nestedView = shell.querySelector('ui-view');
      expect(nestedView).toBeTruthy();

      await routerGo(router, 'galaxy.star', { starId: 'rigel' });

      // The retained shell, its nested <ui-view>, and the leaf all survive: the
      // rebuild cascade that clamped scroll position in #723 never starts.
      expect(uiView.firstElementChild).toBe(shell);
      expect(shell.querySelector('ui-view')).toBe(nestedView);
      expect(countsFor('test-retained-shell').constructed).toBe(1);
      expect(countsFor('test-retained-shell').disconnected).toBe(0);
      // The leaf's own param is not dynamic, so `galaxy.star` really re-enters
      // and a fresh leaf is correct. Only the retained ancestor must survive.
      expect(countsFor('test-retained-leaf').constructed).toBe(2);
    });

    it('should hand a retained parent the latest successful transition', async () => {
      const { uiView } = await setupRouter(nestedStates);

      await routerGo(router, 'galaxy.star', { starId: 'sun' });
      // SAFETY: the 'galaxy' state renders a TestRetainedShell as the view's child
      const shell = uiView.firstElementChild as TestRetainedShell;

      await routerGo(router, 'galaxy.star', { starId: 'rigel' });
      await waitForUpdate(shell);

      const latest = router.globals.successfulTransitions.peekTail();
      expect(uiView.firstElementChild).toBe(shell);
      expect(shell._uiViewProps?.transition).toBe(latest);
      expect(shell._uiViewProps?.resolves.$transition$).toBe(latest);
      expect(shell._uiViewProps?.transition?.params().starId).toBe('rigel');
    });

    it('should hand an element retained by a dynamic param the latest successful transition', async () => {
      const { uiView } = await setupRouter([dynamicStar]);

      await routerGo(router, 'star', { starId: 'sun' });
      // SAFETY: the 'star' state renders a TestRetainedLeaf as the view's child
      const leaf = uiView.firstElementChild as TestRetainedLeaf;

      await routerGo(router, 'star', { starId: 'rigel' });
      await waitForUpdate(leaf);

      const latest = router.globals.successfulTransitions.peekTail();
      expect(uiView.firstElementChild).toBe(leaf);
      expect(leaf._uiViewProps?.transition).toBe(latest);
      expect(leaf._uiViewProps?.transition?.params().starId).toBe('rigel');
    });

    it('should hand a re-attached element the transition that retained it while detached', async () => {
      const { uiRouter, uiView } = await setupRouter([dynamicStar]);

      await routerGo(router, 'star', { starId: 'sun' });
      // SAFETY: the 'star' state renders a TestRetainedLeaf as the view's child
      const leaf = uiView.firstElementChild as TestRetainedLeaf;

      uiRouter.remove();
      await tick();
      await routerGo(router, 'star', { starId: 'rigel' });
      container.appendChild(uiRouter);
      await waitForUpdate(uiView);
      await waitForUpdate(leaf);

      const latest = router.globals.successfulTransitions.peekTail();
      expect(uiView.routedElement).toBe(leaf);
      expect(countsFor('test-retained-leaf').constructed).toBe(1);
      expect(leaf._uiViewProps?.transition).toBe(latest);
      expect(leaf._uiViewProps?.resolves.$transition$).toBe(latest);
      expect(leaf._uiViewProps?.transition?.params().starId).toBe('rigel');
    });

    it('should hand a re-attached element the params that changed while detached', async () => {
      const { uiRouter, uiView } = await setupRouter([dynamicStar]);

      await routerGo(router, 'star', { starId: 'sun' });
      // SAFETY: the 'star' state renders a TestRetainedLeaf as the view's child
      const leaf = uiView.firstElementChild as TestRetainedLeaf;
      await routerGo(router, 'star', { starId: 'rigel' });
      expect(leaf.starId).toBe('rigel');

      uiRouter.remove();
      await tick();
      await routerGo(router, 'star', { starId: 'vega' });
      container.appendChild(uiRouter);
      await waitForUpdate(uiView);
      await waitForUpdate(leaf);

      expect(uiView.routedElement).toBe(leaf);
      expect(leaf.starId).toBe('vega');
      expect(uiView.querySelector('.leaf')?.textContent).toBe('vega');
    });

    it('should keep the element of a cached view and hand it the params it missed while its provider stayed connected', async () => {
      router = createTestRouter([dynamicStar]);
      const slot = document.createElement('div');
      await mountElementInRouter(slot, router, container);

      const view = (show: boolean) =>
        html`${cache(show ? html`<ui-view></ui-view>` : nothing)}`;

      render(view(true), slot);
      router.start();
      await routerGo(router, 'star', { starId: 'sun' });
      const uiView = slot.querySelector('ui-view')!;
      // SAFETY: the 'star' state renders a TestRetainedLeaf as the view's child
      const leaf = uiView.routedElement as TestRetainedLeaf;
      await routerGo(router, 'star', { starId: 'rigel' });
      expect(leaf.starId).toBe('rigel');

      render(view(false), slot);
      await tick();
      expect(uiView.isConnected).toBe(false);
      await routerGo(router, 'star', { starId: 'vega' });
      render(view(true), slot);
      await waitForUpdate(uiView);
      await waitForUpdate(leaf);

      expect(slot.querySelector('ui-view')).toBe(uiView);
      expect(uiView.routedElement).toBe(leaf);
      expect(countsFor('test-retained-leaf').constructed).toBe(1);
      expect(leaf.starId).toBe('vega');
      expect(uiView.querySelector('.leaf')?.textContent).toBe('vega');
    });

    it('should hand a re-attached nested element every param that changed across several missed transitions', async () => {
      const { uiView } = await setupRouter([
        { name: 'pair', url: '/pair', component: TestRetainedShell },
        {
          name: 'pair.child',
          url: '/:a/:b',
          params: { a: { dynamic: true }, b: { dynamic: true } },
          component: TestPairLeaf,
        },
      ]);

      await routerGo(router, 'pair.child', { a: '1', b: '1' });
      // SAFETY: the 'pair' state renders a TestRetainedShell as the view's child
      const shell = uiView.firstElementChild as TestRetainedShell;
      await waitForUpdate(shell);
      const nestedView = shell.querySelector('ui-view')!;
      // SAFETY: 'pair.child' renders a TestPairLeaf into the nested view
      const leaf = nestedView.routedElement as TestPairLeaf;
      expect(leaf).toBeInstanceOf(TestPairLeaf);

      // Registered after the transition that built it, the nested view's onSuccess hook never saw one.
      const slot = nestedView.parentElement!;
      nestedView.remove();
      await tick();
      await routerGo(router, 'pair.child', { a: '2', b: '1' });
      await routerGo(router, 'pair.child', { a: '2', b: '2' });
      slot.appendChild(nestedView);
      await waitForUpdate(nestedView);
      await waitForUpdate(leaf);

      expect(nestedView.routedElement).toBe(leaf);
      expect(countsFor('test-pair-leaf').constructed).toBe(1);
      expect([leaf.a, leaf.b]).toEqual(['2', '2']);
    });

    it('should report a param new to the path since the re-attached element last saw one, even when it is empty', async () => {
      const { uiView } = await setupRouter([
        { name: 'pair', url: '/pair', component: TestPairLeaf },
        {
          name: 'pair.child',
          url: '/child?a',
          params: { a: { dynamic: true } },
        },
      ]);

      await routerGo(router, 'pair');
      // SAFETY: the 'pair' state renders a TestPairLeaf as the view's child
      const leaf = uiView.routedElement as TestPairLeaf;
      const slot = uiView.parentElement!;

      uiView.remove();
      await tick();
      await routerGo(router, 'pair.child');
      slot.appendChild(uiView);
      await waitForUpdate(uiView);

      expect(uiView.routedElement).toBe(leaf);
      // The attached path reports it too, as new against the from path.
      expect(leaf.reported).toEqual([['a']]);
    });

    describe('when the state changes while its router is detached', () => {
      async function detachAcross(
        go: () => Promise<void>,
      ): Promise<{ uiView: UiView; leaf: TestRetainedLeaf }> {
        const { uiRouter, uiView } = await setupRouter([
          dynamicStar,
          { name: 'other', url: '/other', component: TestRetainedOther },
          { name: 'blank', url: '/blank' },
        ]);

        await routerGo(router, 'star', { starId: 'sun' });
        // SAFETY: the 'star' state renders a TestRetainedLeaf as the view's child
        const leaf = uiView.firstElementChild as TestRetainedLeaf;

        uiRouter.remove();
        await tick();
        await go();
        container.appendChild(uiRouter);
        await waitForUpdate(uiView);
        await tick();

        return { uiView, leaf };
      }

      it('should show the fallback when it exits to a state with no view', async () => {
        const { uiView } = await detachAcross(async () => {
          await routerGo(router, 'blank');
        });

        expect(uiView.routedElement).toBeNull();
      });

      it('should render the new component when it exits to another', async () => {
        const { uiView, leaf } = await detachAcross(async () => {
          await routerGo(router, 'other');
        });

        expect(uiView.routedElement).toBeInstanceOf(TestRetainedOther);
        expect(leaf.isConnected).toBe(false);
      });

      it('should build a fresh element when it exits and re-enters the same state', async () => {
        const { uiView, leaf } = await detachAcross(async () => {
          await routerGo(router, 'other');
          await routerGo(router, 'star', { starId: 'sun' });
        });

        expect(uiView.routedElement).toBeInstanceOf(TestRetainedLeaf);
        expect(uiView.routedElement).not.toBe(leaf);
        expect(countsFor('test-retained-leaf').constructed).toBe(2);
      });
    });

    it('should keep a template component’s nodes when only a dynamic param changes', async () => {
      const { uiView } = await setupRouter([
        {
          ...dynamicStar,
          component: ({ transition }) =>
            html`<p class="star">${transition?.params().starId}</p>`,
        },
      ]);

      await routerGo(router, 'star', { starId: 'sun' });
      await waitForUpdate(uiView);
      const star = uiView.querySelector('.star');
      expect(star?.textContent).toBe('sun');

      await routerGo(router, 'star', { starId: 'rigel' });
      await waitForUpdate(uiView);

      expect(uiView.querySelector('.star')).toBe(star);
      expect(star?.textContent).toBe('rigel');
    });

    it('should keep a template component’s nodes across a re-attach and show the param that changed while detached', async () => {
      const { uiRouter, uiView } = await setupRouter([
        {
          ...dynamicStar,
          component: ({ transition }) =>
            html`<p class="star">${transition?.params().starId}</p>`,
        },
      ]);

      await routerGo(router, 'star', { starId: 'sun' });
      await waitForUpdate(uiView);
      const star = uiView.querySelector('.star');

      uiRouter.remove();
      await tick();
      await routerGo(router, 'star', { starId: 'rigel' });
      container.appendChild(uiRouter);
      await waitForUpdate(uiView);

      expect(uiView.querySelector('.star')).toBe(star);
      expect(star?.textContent).toBe('rigel');
    });

    it('should keep a retained template parent and its nested view when a child param changes', async () => {
      const { uiView } = await setupRouter([
        {
          name: 'galaxy',
          url: '/galaxy',
          component: () => html`<section><ui-view></ui-view></section>`,
        },
        {
          name: 'galaxy.star',
          url: '/star/:starId',
          component: TestRetainedLeaf,
        },
      ]);

      await routerGo(router, 'galaxy.star', { starId: 'sun' });
      const section = uiView.querySelector('section');
      const nestedView = section?.querySelector('ui-view');
      expect(nestedView).toBeTruthy();

      await routerGo(router, 'galaxy.star', { starId: 'rigel' });
      await waitForUpdate(uiView);

      expect(uiView.querySelector('section')).toBe(section);
      expect(section?.querySelector('ui-view')).toBe(nestedView);
    });

    it('should mint a new element when the state changes', async () => {
      const { uiView } = await setupRouter(nestedStates);

      await routerGo(router, 'galaxy.star', { starId: 'sun' });
      const shell = uiView.firstElementChild;

      await routerGo(router, 'other');

      expect(uiView.firstElementChild).toBeInstanceOf(TestRetainedOther);
      expect(uiView.firstElementChild).not.toBe(shell);
      expect(countsFor('test-retained-shell').disconnected).toBe(1);
    });

    it('should build a fresh element when a non-sticky state is re-entered', async () => {
      const { uiView } = await setupRouter(nestedStates);

      await routerGo(router, 'galaxy.star', { starId: 'sun' });
      const first = uiView.firstElementChild;

      await routerGo(router, 'other');
      await routerGo(router, 'galaxy.star', { starId: 'sun' });

      expect(uiView.firstElementChild).toBeInstanceOf(TestRetainedShell);
      expect(uiView.firstElementChild).not.toBe(first);
      expect(countsFor('test-retained-shell').constructed).toBe(2);
    });

    it('should rebuild a template component when a non-dynamic param re-enters its state', async () => {
      const { uiView } = await setupRouter([
        {
          name: 'planet',
          url: '/planet/:planetId',
          component: () => html`<p class="planet">planet</p>`,
        },
      ]);

      await routerGo(router, 'planet', { planetId: 'earth' });
      await waitForUpdate(uiView);
      const first = uiView.querySelector('.planet');
      expect(first).toBeTruthy();

      await routerGo(router, 'planet', { planetId: 'mars' });
      await waitForUpdate(uiView);

      expect(uiView.querySelector('.planet')).toBeTruthy();
      expect(uiView.querySelector('.planet')).not.toBe(first);
    });

    it('should reuse a sticky instance across exit and re-entry', async () => {
      const { uiView } = await setupRouter([
        { name: 'sticky', url: '/sticky', component: TestStickyComponent },
        { name: 'other', url: '/other', component: TestRetainedOther },
      ]);

      await routerGo(router, 'sticky');
      const first = uiView.firstElementChild;
      expect(first).toBeInstanceOf(TestStickyComponent);

      await routerGo(router, 'other');
      await routerGo(router, 'sticky');

      expect(uiView.firstElementChild).toBe(first);
      expect(countsFor('test-sticky-component').constructed).toBe(1);
    });
  });

  describe('routedElement', () => {
    let content = defer<string>();

    beforeEach(() => {
      content = defer<string>();
    });

    const routedStates: LitStateDeclaration[] = [
      {
        name: 'template',
        url: '/template',
        component: () =>
          html`<p class="first">First</p>
            <p>Second</p>`,
      },
      {
        name: 'deferred',
        url: '/deferred',
        component: () =>
          html`${until(
            content.promise.then(
              (text) => html`<p class="content">${text}</p>`,
            ),
            html`<p class="skeleton">Loading</p>`,
          )}`,
      },
      { name: 'from', url: '/from', component: TestSwapFrom },
      { name: 'to', url: '/to', component: TestSwapTo },
      { name: 'blank', url: '/blank' },
    ];

    it('should be null while the fallback set shows', async () => {
      const { uiView } = await setupRouter(routedStates);

      await routerGo(router, 'blank');

      expect(uiView.routedElement).toBeNull();
      expect(uiView.querySelector('[routed]')).toBeNull();
    });

    it('should be a template component’s first element, marked routed', async () => {
      const { uiView } = await setupRouter(routedStates);

      await routerGo(router, 'template');

      const first = uiView.querySelector('.first');
      expect(uiView.routedElement).toBe(first);
      expect(uiView.querySelectorAll('[routed]')).toEqual(
        uiView.querySelectorAll('.first'),
      );
    });

    it('should move the mark when until() swaps a template’s skeleton for content', async () => {
      const { uiView } = await setupRouter(routedStates);
      await routerGo(router, 'deferred');
      const skeleton = uiView.querySelector('.skeleton');
      expect(skeleton?.hasAttribute('routed')).toBe(true);

      content.resolve('Loaded');
      await tick();

      const loaded = uiView.querySelector('.content');
      expect(uiView.routedElement).toBe(loaded);
      expect(loaded?.hasAttribute('routed')).toBe(true);
      expect(skeleton?.isConnected).toBe(false);
      expect(skeleton?.hasAttribute('routed')).toBe(false);
    });

    it('should move the mark when until() resolves while the view is detached', async () => {
      const { uiRouter, uiView } = await setupRouter(routedStates);
      await routerGo(router, 'deferred');
      const skeleton = uiView.querySelector('.skeleton');

      uiRouter.remove();
      content.resolve('Loaded');
      await tick();
      container.appendChild(uiRouter);
      await tick();

      const loaded = uiView.querySelector('.content');
      expect(uiView.routedElement).toBe(loaded);
      expect(loaded?.hasAttribute('routed')).toBe(true);
      expect(skeleton?.hasAttribute('routed')).toBe(false);
    });

    it('should be the incoming class element while the outgoing one stands', async () => {
      const { uiView } = await setupRouter(routedStates);
      await routerGo(router, 'from');
      const from = uiView.routedElement;
      expect(from?.hasAttribute('routed')).toBe(true);
      swapToHeld = true;

      await routerGo(router, 'to');

      expect(uiView.routedElement).toBeInstanceOf(TestSwapTo);
      expect(uiView.routedElement?.hasAttribute('routed')).toBe(true);
      expect(from?.isConnected).toBe(true);
      expect(from?.hasAttribute('routed')).toBe(false);
    });

    it('should move the mark off a class element when the fallback returns', async () => {
      const { uiView } = await setupRouter(routedStates);
      await routerGo(router, 'from');
      const from = uiView.routedElement;

      await routerGo(router, 'blank');

      expect(uiView.routedElement).toBeNull();
      expect(from?.hasAttribute('routed')).toBe(false);
    });
  });

  // https://github.com/simshanith/lit-ui-router/issues/757
  describe('swapping a changed element', () => {
    const swapStates: LitStateDeclaration[] = [
      { name: 'from', url: '/from', component: TestSwapFrom },
      { name: 'to', url: '/to', component: TestSwapTo },
      { name: 'other', url: '/other', component: TestRetainedOther },
      { name: 'slow', url: '/slow', component: TestSwapSlow },
    ];

    it('should keep the outgoing element until the incoming one has rendered', async () => {
      const { uiView } = await setupRouter(swapStates);
      await routerGo(router, 'from');

      let incoming: { standing?: boolean; rendered?: boolean } | undefined;
      onLeafLeaving = () => {
        const to = uiView.querySelector('test-swap-to');
        incoming = { standing: to?.isConnected, rendered: to?.hasUpdated };
      };

      await routerGo(router, 'to');

      expect(incoming).toEqual({ standing: true, rendered: true });
      expect(uiView).toEqualDom(
        '<ui-view><test-swap-to routed=""><div class="to">To</div></test-swap-to></ui-view>',
      );
      // Inserted once, never moved: the incoming element is not reconnected.
      expect(countsFor('test-swap-to').connected).toBe(1);
      expect(countsFor('test-swap-from').disconnected).toBe(1);
    });

    it('should hold the outgoing element until the incoming one’s first update', async () => {
      const { uiView } = await setupRouter(swapStates);
      await routerGo(router, 'from');
      const from = uiView.routedElement;
      swapToHeld = true;

      await routerGo(router, 'to');

      // SAFETY: the 'to' state renders a TestSwapTo
      const to = uiView.routedElement as TestSwapTo;
      expect(to).toBeInstanceOf(TestSwapTo);
      expect(from?.isConnected).toBe(true);
      expect(uiView.children).toHaveLength(2);

      swapToHeld = false;
      to.requestUpdate();
      await tick();

      expect(from?.isConnected).toBe(false);
      expect(uiView.children).toHaveLength(1);
      expect(uiView.routedElement).toBe(to);
    });

    it('should not wait out an updateComplete that outlasts the first update', async () => {
      const { uiView } = await setupRouter(swapStates);
      await routerGo(router, 'from');
      const from = uiView.routedElement;
      const gate = defer();
      slowGate = gate.promise;

      await routerGo(router, 'slow');

      expect(from?.isConnected).toBe(false);
      expect(uiView.children).toHaveLength(1);
      expect(uiView.routedElement).toBeInstanceOf(TestSwapSlow);
      gate.resolve();
    });

    it('should keep the rendered element when an unrendered incoming one is superseded', async () => {
      const { uiView } = await setupRouter(swapStates);
      await routerGo(router, 'from');
      swapToHeld = true;

      let next: { rendered?: boolean } | undefined;
      onLeafLeaving = () => {
        next = {
          rendered: uiView.querySelector('test-retained-other')?.hasUpdated,
        };
      };

      await routerGo(router, 'to');
      await routerGo(router, 'other');

      // The unrendered `to` gave way; `from` stood until `other` had rendered.
      expect(next).toEqual({ rendered: true });
      expect(uiView.children).toHaveLength(1);
      expect(uiView.routedElement).toBeInstanceOf(TestRetainedOther);
      expect(countsFor('test-swap-from').disconnected).toBe(1);
      expect(countsFor('test-swap-to').disconnected).toBe(1);
    });

    it('should not let a superseded element’s late first update retire the current one', async () => {
      const { uiView } = await setupRouter(swapStates);
      await routerGo(router, 'from');
      swapToHeld = true;
      await routerGo(router, 'to');
      // SAFETY: the 'to' state renders a TestSwapTo
      const to = uiView.routedElement as TestSwapTo;
      swapToHeld = false;

      // The view's update queues `to`'s, which runs after `other` superseded it.
      await routerGo(router, 'other');
      await uiView.updateComplete;

      expect(to.hasUpdated).toBe(true);
      expect(uiView.children).toHaveLength(1);
      expect(uiView.routedElement).toBeInstanceOf(TestRetainedOther);
      expect(uiView.routedElement?.isConnected).toBe(true);
      expect(countsFor('test-swap-from').disconnected).toBe(1);
    });

    it('should keep a sticky element in place when it returns before its replacement rendered', async () => {
      const { uiView } = await setupRouter([
        { name: 'sticky', url: '/sticky', component: TestStickyComponent },
        ...swapStates,
      ]);

      await routerGo(router, 'sticky');
      const sticky = uiView.routedElement;
      swapToHeld = true;
      await routerGo(router, 'to');

      await routerGo(router, 'sticky');

      expect(uiView.routedElement).toBe(sticky);
      expect(uiView.children).toHaveLength(1);
      expect(countsFor('test-sticky-component').connected).toBe(1);
      expect(countsFor('test-swap-to').disconnected).toBe(1);
    });

    it('should have retired the outgoing element by the view’s next updateComplete', async () => {
      const { uiView } = await setupRouter(swapStates);
      await routerGo(router, 'from');
      const from = uiView.routedElement;
      swapToHeld = true;
      await routerGo(router, 'to');
      // SAFETY: the 'to' state renders a TestSwapTo
      const to = uiView.routedElement as TestSwapTo;

      swapToHeld = false;
      to.requestUpdate();
      await to.updateComplete;
      await uiView.updateComplete;

      expect(from?.isConnected).toBe(false);
      expect(uiView.children).toHaveLength(1);
    });

    it.each([
      ['light DOM', TestRetainedShell],
      ['a shadow root', TestShadowShell],
    ])(
      'should not route into the outgoing element’s nested views in %s',
      async (_, shell) => {
        const { uiView } = await setupRouter([
          { name: 'galaxy', url: '/galaxy/:id', component: shell },
          { name: 'galaxy.star', url: '/star', component: TestRetainedLeaf },
        ]);

        await routerGo(router, 'galaxy.star', { id: 'milky-way' });

        await routerGo(router, 'galaxy.star', { id: 'andromeda' });

        expect(uiView.children).toHaveLength(1);
        expect(countsFor('test-retained-leaf').constructed).toBe(2);
        expect(countsFor('test-retained-leaf').connected).toBe(2);
      },
    );

    it('should swap straight to a template component', async () => {
      const { uiView } = await setupRouter([
        ...swapStates,
        {
          name: 'template',
          url: '/template',
          component: () => html`<p class="template">Template</p>`,
        },
      ]);

      await routerGo(router, 'from');

      await routerGo(router, 'template');

      expect(uiView).toEqualDom(
        '<ui-view><p class="template" routed="">Template</p></ui-view>',
      );
      expect(countsFor('test-swap-from').disconnected).toBe(1);
    });
  });

  // Which router a view holds is provenance, not a value: one a seek produced
  // can be superseded by a provider that upgraded late or by the
  // `<ui-router>` the view has just been attached under, while one the app
  // assigned is final.
  describe('router provenance', () => {
    function registeredCount(target: UIRouterLit) {
      return target.viewService['_uiViews'].length;
    }

    it('should register once a provider answers after it connected', async () => {
      router = createTestRouter(homeStates);
      // Connected with nothing to answer the seek: the upgrade-order case.
      const uiView = document.createElement('ui-view');
      container.appendChild(uiView);
      // Installed in the same task, so the provider is there by the first update.
      const uninstall = provideRouter(container, router);

      try {
        await waitForUpdate(uiView);

        expect(uiView.uiRouter).toBe(router);
        expect(router.viewService.available()).toContain('$default');

        router.start();
        await routerGo(router, 'home');
        await waitForUpdate(uiView);

        expect(uiView.querySelector('.home-content')).not.toBeNull();
      } finally {
        uninstall();
      }
    });

    it('should render a late provider’s state in its first update, without a change-in-update warning', async () => {
      router = createTestRouter(homeStates);
      router.start();
      await routerGo(router, 'home');

      // lit issues each warning once per realm; forget any earlier one so a repeat here is seen.
      // SAFETY: lit's dev build keeps the warnings it issued in this optional global set
      const issued = (globalThis as { litIssuedWarnings?: Set<string> })
        .litIssuedWarnings;

      for (const entry of issued ?? []) {
        if (entry.includes('change-in-update')) issued!.delete(entry);
      }

      const warn = vi.spyOn(console, 'warn');
      const uiView = document.createElement('ui-view');
      container.appendChild(uiView);
      const uninstall = provideRouter(container, router);

      try {
        expect(await uiView.updateComplete).toBe(true);
        expect(uiView.querySelector('.home-content')).not.toBeNull();
        expect(warn).not.toHaveBeenCalledWith(
          expect.stringContaining('change-in-update'),
        );
      } finally {
        warn.mockRestore();
        uninstall();
      }
    });

    it('should re-register with the <ui-router> it is moved under', async () => {
      // Its own declarations per router: registering one twice rebinds it to the later registry.
      const ownHomeStates = (): LitStateDeclaration[] => [
        {
          name: 'home',
          url: '/home',
          component: () => html`<div class="home-content">Home</div>`,
        },
      ];

      const routerA = createTestRouter(ownHomeStates());
      const routerB = createTestRouter(ownHomeStates());
      const elementA = document.createElement('ui-router');
      elementA.uiRouter = routerA;
      const elementB = document.createElement('ui-router');
      elementB.uiRouter = routerB;
      container.append(elementA, elementB);

      const uiView = document.createElement('ui-view');
      elementA.appendChild(uiView);
      routerA.start();
      routerB.start();
      await routerGo(routerA, 'home');
      await waitForUpdate(uiView);
      expect(uiView.querySelector('.home-content')).not.toBeNull();

      elementB.appendChild(uiView);
      await waitForUpdate(uiView);

      expect(uiView.uiRouter).toBe(routerB);
      expect(registeredCount(routerA)).toBe(0);
      expect(registeredCount(routerB)).toBe(1);

      // Views below ask this one for the router, so they must be told the same.
      const nested = document.createElement('div');
      uiView.appendChild(nested);
      // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path under test (#874)
      expect(UIRouterLitElement.seekRouter(nested)).toBe(routerB);
    });
  });

  describe('parent-view seek across a shadow boundary', () => {
    /** A `ui-view-context` event as a listener outside the source's shadow root sees it: `target` retargeted to the host. */
    function retargeted(host: UiView, source: Node): UiViewContextEvent {
      // SAFETY: the `target` and `composedPath` a UiViewContextEvent carries are defined below
      const event = new CustomEvent(UIRouterLitElement.uiViewContextEventName, {
        bubbles: true,
        composed: true,
        detail: { parentView: null },
      }) as UiViewContextEvent;

      Object.defineProperty(event, 'target', { value: host });
      Object.defineProperty(event, 'composedPath', {
        value: () => [source, host],
      });

      return event;
    }

    it('should answer for a view inside its own shadow root', async () => {
      const { uiView } = await setupRouter(homeStates);
      const inner = document.createElement('ui-view');

      const event = retargeted(uiView, inner);
      uiView['onUiViewContextEvent'](event);

      expect(event.detail.parentView).toBe(uiView);
    });

    it('should still decline the seek it dispatched itself', async () => {
      const { uiView } = await setupRouter(homeStates);

      const event = retargeted(uiView, uiView);
      uiView['onUiViewContextEvent'](event);

      expect(event.detail.parentView).toBeNull();
    });

    /** A `context-request` for {@link parentUiViewContext} as a listener outside the source's shadow root sees it: `target` retargeted to the host. */
    function retargetedRequest(
      host: UiView,
      source: Node,
      callback: (value: ParentUiView | undefined) => void,
    ): Event {
      const event = new ContextRequestEvent(parentUiViewContext, callback);
      Object.defineProperty(event, 'target', { value: host });
      Object.defineProperty(event, 'composedPath', {
        value: () => [source, host],
      });

      return event;
    }

    it('should answer a request from a view inside its own shadow root', async () => {
      const { uiView } = await setupRouter(homeStates);
      const inner = document.createElement('ui-view');
      const callback = vi.fn();

      const event = retargetedRequest(uiView, inner, callback);
      uiView['onParentViewContextRequest'](event);

      expect(callback).toHaveBeenCalledWith(uiView, undefined);
    });

    it('should still decline the request it dispatched itself', async () => {
      const { uiView } = await setupRouter(homeStates);
      const callback = vi.fn();

      const event = retargetedRequest(uiView, uiView, callback);
      uiView['onParentViewContextRequest'](event);

      expect(callback).not.toHaveBeenCalled();
    });
  });

  describe('capturing hold content', () => {
    const holdStates: LitStateDeclaration[] = [
      ...homeStates,
      { name: 'blank', url: '/blank' },
    ];

    it('should not capture a rendered view’s own nodes from a clone', async () => {
      const { uiRouter, uiView } = await setupRouter(holdStates);
      await routerGo(router, 'home');
      await waitForUpdate(uiView);
      expect(uiView.querySelector('.home-content')).not.toBeNull();

      // A clone carries lit's nodes and part markers with `hasUpdated` false.
      // SAFETY: a clone of a <ui-view> upgrades to a UiView
      const clone = uiView.cloneNode(true) as UiView;
      uiRouter.appendChild(clone);
      await waitForUpdate(clone);

      expect(clone['fallback']).toBeUndefined();

      await routerGo(router, 'blank');
      await waitForUpdate(clone);

      // Nothing was captured, so the hold render is the bare slot template
      // rather than a replay of the routed markup the clone carried.
      expect(clone.render()).toMatchObject({ strings: ['<slot></slot>'] });
    });

    it('should capture nothing on a clone of a routed clone', async () => {
      const { uiRouter, uiView } = await setupRouter(holdStates, {
        configure: (el) => {
          el.innerHTML = '<p class="hold">hold</p>';
        },
      });

      await routerGo(router, 'home');
      await waitForUpdate(uiView);

      // SAFETY: a clone of a <ui-view> upgrades to a UiView
      const first = uiView.cloneNode(true) as UiView;
      uiRouter.appendChild(first);
      await waitForUpdate(first);

      // SAFETY: a clone of a <ui-view> upgrades to a UiView
      const second = first.cloneNode(true) as UiView;
      uiRouter.appendChild(second);
      await waitForUpdate(second);

      expect(second['fallback']).toBeUndefined();
    });

    it('should capture the fallback a clone carries from a view showing it', async () => {
      const { uiRouter, uiView } = await setupRouter(holdStates, {
        configure: (el) => {
          el.innerHTML = '<p class="hold">hold</p>';
        },
      });

      await routerGo(router, 'blank');
      await waitForUpdate(uiView);

      // SAFETY: a clone of a <ui-view> upgrades to a UiView
      const clone = uiView.cloneNode(true) as UiView;
      uiRouter.appendChild(clone);
      await waitForUpdate(clone);
      expect(clone.querySelectorAll('p.hold')).toHaveLength(1);

      await routerGo(router, 'home');
      await waitForUpdate(clone);

      expect(clone.querySelector('.home-content')).not.toBeNull();
      expect(clone.querySelector('p.hold')).toBeNull();
    });

    it('should capture at most once across a re-attach before its first update', async () => {
      router = createTestRouter(holdStates);
      const uiRouterEl = document.createElement('ui-router');
      uiRouterEl.uiRouter = router;
      container.appendChild(uiRouterEl);

      const uiView = document.createElement('ui-view');
      uiView.innerHTML = '<p class="hold">hold</p>';
      uiRouterEl.appendChild(uiView);
      // Detached and re-attached in the same task, with content arriving in between.
      uiView.remove();
      uiView.innerHTML = '<p class="late">late</p>';
      uiRouterEl.appendChild(uiView);
      await waitForUpdate(uiView);

      // One capture: the fallback set is the first attach's node, taken once,
      // and `<p class="late">` arrived too late to join it.
      // SAFETY: the authored prefix in front of the render is a lone <p>
      const fallbackNodes = uiView['fallbackNodes'] as Element[];
      expect(fallbackNodes.map((node) => node.className)).toEqual(['hold']);
      expect(uiView.querySelectorAll('p.hold')).toHaveLength(1);
    });

    it('should capture only what stands ahead of a render it connects with', async () => {
      router = createTestRouter(holdStates);
      const uiRouterEl = document.createElement('ui-router');
      uiRouterEl.uiRouter = router;
      container.appendChild(uiRouterEl);

      const uiView = document.createElement('ui-view');
      uiView.innerHTML = `<p class="hold">hold</p>${heldMarkup}`;
      uiRouterEl.appendChild(uiView);
      await waitForUpdate(uiView);

      // Never deferred, so the capture is the connect's: the render's nodes and
      // markers behind the authored <p> are no part of the fallback set.
      const fallbackNodes = uiView['fallbackNodes'];
      expect(fallbackNodes).toHaveLength(1);
      expect(fallbackNodes[0]).toBe(uiView.querySelector('p.hold'));
      expect(uiView.querySelector('p.held')).not.toBeNull();
    });
  });

  // The fallback set is moved, never copied, so the nodes on screen are the
  // authored ones and any binding inside them stays live.
  describe('fallback content identity', () => {
    const fallbackStates: LitStateDeclaration[] = [
      ...homeStates,
      { name: 'blank', url: '/blank' },
    ];

    /** Mounts a host whose shadow template authors the fallback, so the nodes are lit's own. */
    async function mountFallbackHost() {
      router = createTestRouter(fallbackStates);
      const host = document.createElement('test-fallback-host');
      await mountElementInRouter(host, router, container);
      router.start();
      await tick();
      const uiView = host.shadowRoot!.querySelector('ui-view')!;
      await waitForUpdate(uiView);

      return { host, uiView };
    }

    /** Mounts static fallback markup, present on the element before it connects. */
    async function mountAuthoredFallback() {
      const { uiView } = await setupRouter(fallbackStates, {
        configure: (el) => {
          el.innerHTML = '<p class="hold">hold</p>';
        },
      });

      await waitForUpdate(uiView);

      return uiView;
    }

    async function cycle(uiView: UiView) {
      await routerGo(router, 'home');
      await waitForUpdate(uiView);
      await routerGo(router, 'blank');
      await waitForUpdate(uiView);
    }

    it('should keep the same authored <slot> across component transitions', async () => {
      const { uiView } = await mountFallbackHost();
      const slot = uiView.querySelector('slot');
      expect(slot).not.toBeNull();

      await cycle(uiView);
      expect(uiView.querySelector('slot')).toBe(slot);

      await cycle(uiView);
      expect(uiView.querySelector('slot')).toBe(slot);
    });

    it('should keep a binding inside the fallback live', async () => {
      const { host, uiView } = await mountFallbackHost();
      expect(uiView.querySelector('p.fallback')!.textContent).toBe('first');

      host.label = 'second';
      await waitForUpdate(host);
      expect(uiView.querySelector('p.fallback')!.textContent).toBe('second');

      await cycle(uiView);

      host.label = 'third';
      await waitForUpdate(host);
      expect(uiView.querySelector('p.fallback')!.textContent).toBe('third');
    });

    it('should show the same static nodes again after a component comes and goes', async () => {
      const uiView = await mountAuthoredFallback();
      const hold = uiView.querySelector('p.hold');
      expect(hold).not.toBeNull();

      await routerGo(router, 'home');
      await waitForUpdate(uiView);
      expect(uiView.querySelector('p.hold')).toBeNull();

      await routerGo(router, 'blank');
      await waitForUpdate(uiView);
      expect(uiView.querySelector('p.hold')).toBe(hold);
    });

    it('should stand past lit’s markers without doubling', async () => {
      const uiView = await mountAuthoredFallback();

      // A parent part trailing in the view clears to the element's end, so the render's markers stand ahead of the fallback.
      const markerAt = () =>
        [...uiView.childNodes].map((node) => node.nodeType).lastIndexOf(8);

      const holdAt = () =>
        [...uiView.childNodes].indexOf(uiView.querySelector('p.hold')!);

      expect(markerAt()).toBeGreaterThan(-1);
      expect(holdAt()).toBeGreaterThan(markerAt());

      await cycle(uiView);
      await cycle(uiView);

      expect(uiView.querySelectorAll('p.hold')).toHaveLength(1);
      expect(holdAt()).toBeGreaterThan(markerAt());
    });
  });

  // The two protected hooks a subclass renders its own content through.
  describe('capturing content in place', () => {
    /** Mounts the subclass with `markup` already in it, the way a filled element arrives. */
    async function mountInPlace(markup: string): Promise<TestInPlaceView> {
      const uiRouterEl = document.createElement('ui-router');
      uiRouterEl.uiRouter = router;
      container.appendChild(uiRouterEl);
      uiRouterEl.innerHTML = `<test-in-place-view>${markup}</test-in-place-view>`;
      const view = uiRouterEl.querySelector('test-in-place-view')!;
      await waitForUpdate(view);

      return view;
    }

    beforeEach(() => {
      router = createTestRouter(homeStates);
    });

    it('should take what stands ahead of a render, and leave it standing', async () => {
      const view = await mountInPlace(`<p class="hold">hold</p>${heldMarkup}`);

      // SAFETY: the authored prefix in front of the render is a lone <p>

      const fallbackNodes = view['fallbackNodes'] as Element[];
      expect(fallbackNodes.map((node) => node.className)).toEqual(['hold']);
      // Not parked: the nodes were already in the document when they were taken.
      expect(view['fallbackParked']).toBe(false);
      expect(view.querySelector('p.hold')).toBe(fallbackNodes[0]);
    });

    it('should take nothing from an element holding a render from its first child', async () => {
      const view = await mountInPlace(heldMarkup);

      expect(view['fallback']).toBeUndefined();
      expect(view['fallbackNodes']).toHaveLength(0);
    });

    it('should keep the set it took when content arrives in front of it', async () => {
      const view = await mountInPlace('<p class="hold">hold</p>');
      const hold = view.querySelector('p.hold')!;

      view.insertAdjacentHTML('afterbegin', '<p class="late">late</p>');
      view.requestUpdate();
      await waitForUpdate(view);

      const fallbackNodes = view['fallbackNodes'];
      expect(fallbackNodes).toEqual([hold]);
    });
  });

  describe('context-request for the router', () => {
    it('should answer a descendant of a view fed by .uiRouter alone', async () => {
      router = createTestRouter(homeStates);
      const uiView = document.createElement('ui-view');
      uiView.uiRouter = router;
      container.appendChild(uiView);
      await waitForUpdate(uiView);

      const child = document.createElement('div');
      uiView.appendChild(child);

      expect(requestContext(child, routerContext)).toBe(router);
    });
  });
});
