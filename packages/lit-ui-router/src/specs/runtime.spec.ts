import { describe, it, expect, afterEach } from 'vitest';
import { html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { memoryLocationPlugin as coreMemoryLocationPlugin } from '@uirouter/core';
import type { RawParams, Transition } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { UIRouterLit as CoreUIRouterLit } from '../core.js';
import type { LitStateDeclaration as CoreLitStateDeclaration } from '../interface.js';
// Satisfies lint-templates's static definer trace; `../runtime.js` registers the same class.
import '../ui-view.register.js';
import {
  LitViewConfig,
  SrefStatusController,
  TransitionController,
  UIRouterLit,
  UIRouterLitElement,
  UiView,
  isRoutedLitElement,
  srefActiveClass,
  srefAriaCurrent,
  srefHref,
  uiSref,
  uiSrefActive,
  viewRendered,
  type LitStateDeclaration,
  type UIViewInjectedProps,
  type UiOnExit,
  type UiOnParamsChanged,
} from '../runtime.js';
import { tick, waitForUpdate } from './test-utils.js';

@customElement('rt-profile-view')
class RtProfileView extends LitElement {
  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps;

  render() {
    return html`<div class="profile">
      Profile: ${this.uiViewProps?.transition?.params().id ?? 'none'}
    </div>`;
  }
}

@customElement('rt-sticky-view')
class RtStickyView extends LitElement {
  static sticky = true;
  static instances = 0;

  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps;

  constructor() {
    super();
    RtStickyView.instances++;
  }

  render() {
    return html`<div class="sticky">Sticky</div>`;
  }
}

@customElement('rt-params-view')
class RtParamsView extends LitElement implements UiOnParamsChanged {
  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps;

  changedCalls: { params: RawParams; transition?: Transition }[] = [];

  uiOnParamsChanged(newParams: RawParams, trans?: Transition): void {
    this.changedCalls.push({ params: newParams, transition: trans });
  }

  render() {
    return html`<div class="params">
      Filter: ${this.uiViewProps?.transition?.params().filter ?? ''}
    </div>`;
  }
}

@customElement('rt-guard-view')
class RtGuardView extends LitElement implements UiOnExit {
  allowExit = false;
  exitCalls = 0;

  uiCanExit(): boolean {
    this.exitCalls++;

    return this.allowExit;
  }

  render() {
    return html`<div class="guard">Guarded</div>`;
  }
}

@customElement('rt-nav-host')
class RtNavHost extends LitElement {
  readonly status = new SrefStatusController(this, { state: 'items' });
  readonly transitions = new TransitionController(this);

  createRenderRoot(): this {
    return this;
  }

  render() {
    return html`
      <span class="current">${this.transitions.current?.name ?? ''}</span>
      <span class="param">${this.transitions.params.id ?? ''}</span>
      <span
        class="ctrl-link ${this.status.active ? 'active' : ''}"
        aria-current=${this.status.ariaCurrent()}
      >
        Items
      </span>
      <a
        id="el-sref"
        ${uiSref('items.detail', { id: '42' })}
        ${uiSrefActive({
          activeClasses: ['is-active'],
          exactClasses: ['is-exact'],
        })}
        >Item 42</a
      >
      <a
        id="attr-sref"
        href=${srefHref('about')}
        class="nav ${srefActiveClass({
          state: 'about',
          activeClasses: ['attr-active'],
          exactClasses: ['attr-exact'],
        })}"
        aria-current=${srefAriaCurrent({ state: 'about' })}
        >About</a
      >
    `;
  }
}

@customElement('rt-headless-nav')
class RtHeadlessNav extends LitElement {
  readonly status = new SrefStatusController(this, { state: 'second' });
  readonly transitions = new TransitionController(this);

  createRenderRoot(): this {
    return this;
  }

  render() {
    return html`
      <span class="current">${this.transitions.current?.name ?? ''}</span>
      <button
        id="go-second"
        ${uiSref('second', {}, { assignHref: 'auto' })}
        ${uiSrefActive({ activeClasses: ['active'] })}
      >
        Second
      </button>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'rt-profile-view': RtProfileView;
    'rt-sticky-view': RtStickyView;
    'rt-params-view': RtParamsView;
    'rt-guard-view': RtGuardView;
    'rt-nav-host': RtNavHost;
    'rt-headless-nav': RtHeadlessNav;
  }
}

function createRuntimeRouter(
  states: LitStateDeclaration[] = [],
  { memory = true, rules = true }: { memory?: boolean; rules?: boolean } = {},
): UIRouterLit {
  const router = new UIRouterLit();

  if (memory) router.plugin(memoryLocationPlugin);

  if (rules) router.plugin(urlRulesPlugin);

  for (const state of states) {
    router.stateRegistry.register(state);
  }

  return router;
}

interface MountedRouter {
  container: HTMLDivElement;
  routerEl: UIRouterLitElement;
  view: UiView;
}

function mountRouter(
  router: UIRouterLit,
  body?: Element | Element[],
): MountedRouter {
  const container = document.createElement('div');
  const routerEl = new UIRouterLitElement();
  routerEl.uiRouter = router;
  container.appendChild(routerEl);
  document.body.appendChild(container);

  const view = new UiView();

  if (body) {
    for (const child of Array.isArray(body) ? body : [body]) {
      routerEl.appendChild(child);
    }
  }

  routerEl.appendChild(view);

  return { container, routerEl, view };
}

describe('lit-ui-router/runtime', () => {
  const cleanups: (() => void)[] = [];

  afterEach(() => {
    while (cleanups.length) {
      cleanups.pop()?.();
    }
  });

  const track = (router: { dispose(): void }, container?: HTMLElement) => {
    cleanups.push(() => {
      container?.remove();
      router.dispose();
    });
  };

  describe('registration and router lifecycle', () => {
    it('defines <ui-router> and <ui-view> and exposes LitViewConfig and isRoutedLitElement', () => {
      expect(customElements.get('ui-router')).toBe(UIRouterLitElement);
      expect(customElements.get('ui-view')).toBe(UiView);
      expect(isRoutedLitElement(RtProfileView)).toBe(true);
      expect(isRoutedLitElement(() => html``)).toBe(false);

      const config = new LitViewConfig([], { $type: 'lit' });
      expect(config).toBeInstanceOf(LitViewConfig);
      expect(config.loaded).toBe(true);
    });

    it('throws when start() is called twice', () => {
      const router = createRuntimeRouter();
      track(router);
      router.start();
      expect(() => router.start()).toThrow('start() called multiple times');
    });

    it('syncs initial rule with memoryLocationPlugin + urlRulesPlugin on start()', async () => {
      const router = createRuntimeRouter([
        {
          name: 'home',
          url: '/home',
          component: () => html`<div class="home">Home</div>`,
        },
      ]);

      router.urlService!.rules!.initial({ state: 'home' });
      const { container, view } = mountRouter(router);
      track(router, container);

      router.start();
      await tick(20);
      await viewRendered(router);

      expect(router.globals.current.name).toBe('home');
      expect(router.urlService!.url()).toBe('/home');
      expect(view.querySelector('.home')?.textContent).toBe('Home');
    });

    it('syncs the view to each location change after start()', async () => {
      const router = createRuntimeRouter([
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
      ]);

      router.urlService!.rules!.initial({ state: 'home' });
      const { container, view } = mountRouter(router);
      track(router, container);

      router.start();
      await tick(20);
      await viewRendered(router);

      // A location change, as Back or Forward makes, outside the router.
      router.locationService!.url('/about');
      await tick(20);
      await viewRendered(router);

      expect(router.globals.current.name).toBe('about');
      expect(view.querySelector('.about')?.textContent).toBe('About');
    });

    it('starts cleanly with memoryLocationPlugin alone (without urlRulesPlugin)', async () => {
      const router = createRuntimeRouter(
        [
          {
            name: 'home',
            url: '/home',
            component: () => html`<div class="mem-only">Memory Only</div>`,
          },
        ],
        { memory: true, rules: false },
      );

      const { container, view } = mountRouter(router);
      track(router, container);

      router.start();
      expect(router.stateService.href('home')).toBeNull();

      const promise = router.stateService.go('home');
      await viewRendered(router, promise.transition);

      expect(router.globals.current.name).toBe('home');
      expect(router.urlService!.url()).toBe('');
      expect(view.querySelector('.mem-only')?.textContent).toBe('Memory Only');
    });
  });

  describe('<ui-view> rendering, classes, sticky, nested, and named views', () => {
    it('renders templates with injected router, transition, and $transition$ resolve', async () => {
      let seenProps: UIViewInjectedProps | undefined;

      const router = createRuntimeRouter([
        {
          name: 'greeting',
          url: '/hello/:name',
          component: (props: UIViewInjectedProps) => {
            seenProps = props;

            return html`<p class="hello">
              Hello ${props.transition?.params().name}
            </p>`;
          },
        },
      ]);

      const { container, view } = mountRouter(router);
      track(router, container);

      router.start();
      const promise = router.stateService.go('greeting', { name: 'World' });
      await viewRendered(router, promise.transition);

      expect(view.querySelector('.hello')?.textContent?.trim()).toBe(
        'Hello World',
      );
      expect(seenProps?.router).toBe(router);
      expect(seenProps?.transition).toBe(promise.transition);
      expect(seenProps?.resolves.$transition$).toBe(promise.transition);
    });

    it('hands a view its resolves, as on core, once resolvesPlugin is installed', async () => {
      const seen: UIViewInjectedProps[] = [];
      const router = new UIRouterLit();
      router.plugin(memoryLocationPlugin);
      router.plugin(urlRulesPlugin);
      router.plugin(resolvesPlugin);

      const pending = new Promise<string>(() => undefined);

      const user: LitStateDeclaration = {
        name: 'user',
        url: '/user/:id',
        resolve: [
          {
            token: 'user',
            deps: ['$stateParams'],
            resolveFn: ({ id }: RawParams) =>
              Promise.resolve({ name: `user ${String(id)}` }),
          },
          {
            token: 'later',
            deps: [],
            resolveFn: () => pending,
            policy: { async: 'NOWAIT' },
          },
        ],
        component: (props: UIViewInjectedProps) => {
          seen.push(props);

          return html`<p class="user">${String(props.resolves.user?.name)}</p>`;
        },
      };

      router.stateRegistry.register(user);

      const { container, view } = mountRouter(router);
      track(router, container);

      router.start();
      const promise = router.stateService.go('user', { id: 7 });
      await viewRendered(router, promise.transition);

      const props = seen.at(-1);

      expect(view.querySelector('.user')?.textContent).toBe('user 7');
      expect(props?.transition).toBe(promise.transition);
      expect(props?.resolves.$transition$).toBe(promise.transition);
      expect(props?.resolves.$stateParams).toEqual({ '#': null, id: '7' });
      expect(props?.resolves.later).toBeInstanceOf(Promise);
    });

    it('renders LitElement classes and reuses sticky instances across exits', async () => {
      RtStickyView.instances = 0;

      const router = createRuntimeRouter([
        { name: 'profile', url: '/profile/:id', component: RtProfileView },
        { name: 'sticky', url: '/sticky', component: RtStickyView },
      ]);

      const { container, view } = mountRouter(router);
      track(router, container);

      router.start();

      const p1 = router.stateService.go('profile', { id: '7' });
      await viewRendered(router, p1.transition);
      // SAFETY: 'profile' state mounts RtProfileView (verified by toBeInstanceOf below)
      const profileEl = view.routedElement as RtProfileView;
      expect(profileEl).toBeInstanceOf(RtProfileView);

      expect(
        profileEl.shadowRoot?.querySelector('.profile')?.textContent?.trim(),
      ).toBe('Profile: 7');

      const p2 = router.stateService.go('sticky');
      await viewRendered(router, p2.transition);
      const firstSticky = view.routedElement;
      expect(firstSticky).toBeInstanceOf(RtStickyView);
      expect(RtStickyView.instances).toBe(1);

      const p3 = router.stateService.go('profile', { id: '8' });
      await viewRendered(router, p3.transition);
      expect(view.routedElement).toBeInstanceOf(RtProfileView);

      const p4 = router.stateService.go('sticky');
      await viewRendered(router, p4.transition);
      expect(view.routedElement).toBe(firstSticky);
      expect(RtStickyView.instances).toBe(1);
    });

    it('renders nested <ui-view> and named views including header@root and ^', async () => {
      const router = createRuntimeRouter([
        {
          name: 'app',
          abstract: true,
          views: {
            $default: () =>
              html`<div class="shell">
                <ui-view name="header"></ui-view>
                <ui-view></ui-view>
              </div>`,
          },
        },
        {
          name: 'app.dashboard',
          url: '/dashboard',
          views: {
            'header@app': () =>
              html`<header class="hdr">Dashboard Header</header>`,
            $default: () =>
              html`<section class="dash"><ui-view></ui-view></section>`,
          },
        },
        {
          name: 'app.dashboard.detail',
          url: '/:item',
          views: {
            'header@app': () =>
              html`<header class="hdr">Detail Header</header>`,
            '@^.^': () => html`<div class="targeted">Parent Target</div>`,
          },
        },
      ]);

      const { container, view } = mountRouter(router);
      track(router, container);
      router.start();

      const p1 = router.stateService.go('app.dashboard');
      await viewRendered(router, p1.transition);
      expect(view.querySelector('.hdr')?.textContent).toBe('Dashboard Header');
      expect(view.querySelector('.dash')).not.toBeNull();

      const p2 = router.stateService.go('app.dashboard.detail', { item: 'a' });
      await viewRendered(router, p2.transition);
      expect(view.querySelector('.hdr')?.textContent).toBe('Detail Header');
      expect(view.querySelector('.targeted')?.textContent).toBe(
        'Parent Target',
      );
    });

    it('fires uiOnParamsChanged on dynamic param changes but not on initial mount or exit', async () => {
      const router = createRuntimeRouter([
        {
          name: 'search',
          url: '/search?filter&page',
          params: {
            filter: { value: 'all', dynamic: true },
            page: { value: '1', dynamic: true },
          },
          component: RtParamsView,
        },
        {
          name: 'other',
          url: '/other',
          component: () => html`<div class="other">Other</div>`,
        },
      ]);

      const { container, view } = mountRouter(router);
      track(router, container);
      router.start();

      const p1 = router.stateService.go('search', {
        filter: 'open',
        page: '1',
      });

      await viewRendered(router, p1.transition);
      // SAFETY: 'search' state mounts RtParamsView (verified by toBeInstanceOf below)
      const paramsEl = view.routedElement as RtParamsView;
      expect(paramsEl).toBeInstanceOf(RtParamsView);
      expect(paramsEl.changedCalls).toHaveLength(0);

      const p2 = router.stateService.go('search', {
        filter: 'closed',
        page: '1',
      });

      await viewRendered(router, p2.transition);
      expect(paramsEl.changedCalls).toHaveLength(1);
      expect(paramsEl.changedCalls[0]?.params).toEqual({ filter: 'closed' });
      expect(paramsEl.changedCalls[0]?.transition).toBe(p2.transition);

      const p3 = router.stateService.go('other');
      await viewRendered(router, p3.transition);
      expect(paramsEl.changedCalls).toHaveLength(1);
    });

    it('honors uiCanExit to block and allow transitions', async () => {
      const router = createRuntimeRouter([
        { name: 'edit', url: '/edit', component: RtGuardView },
        {
          name: 'done',
          url: '/done',
          component: () => html`<div class="done">Done</div>`,
        },
      ]);

      const { container, view } = mountRouter(router);
      track(router, container);
      router.start();

      const p1 = router.stateService.go('edit');
      await viewRendered(router, p1.transition);
      // SAFETY: 'edit' state mounts RtGuardView
      const guardEl = view.routedElement as RtGuardView;

      await expect(router.stateService.go('done')).rejects.toBeDefined();
      expect(guardEl.exitCalls).toBe(1);
      expect(router.globals.current.name).toBe('edit');

      guardEl.allowExit = true;
      const p2 = router.stateService.go('done');
      await viewRendered(router, p2.transition);
      expect(guardEl.exitCalls).toBe(2);
      expect(router.globals.current.name).toBe('done');
      expect(view.querySelector('.done')).not.toBeNull();
    });
  });

  describe('directives and controllers', () => {
    it('wires uiSref, uiSrefActive, srefHref, srefActiveClass, srefAriaCurrent, SrefStatusController, and TransitionController', async () => {
      const router = createRuntimeRouter([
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
        {
          name: 'items',
          url: '/items',
          component: () => html`<div class="items"><ui-view></ui-view></div>`,
        },
        {
          name: 'items.detail',
          url: '/:id',
          component: (props: UIViewInjectedProps) =>
            html`<div class="detail">
              Item ${props.transition?.params().id}
            </div>`,
        },
      ]);

      const nav = document.createElement('rt-nav-host');
      const { container, view } = mountRouter(router, nav);
      track(router, container);
      router.start();

      await waitForUpdate(nav);
      await tick(20);

      const elSref = nav.querySelector<HTMLAnchorElement>('#el-sref')!;
      const attrSref = nav.querySelector<HTMLAnchorElement>('#attr-sref')!;

      expect(elSref.getAttribute('href')).toBe('#/items/42');
      expect(attrSref.getAttribute('href')).toBe('#/about');

      elSref.click();
      await tick(30);
      await viewRendered(router);
      await waitForUpdate(nav);

      expect(router.globals.current.name).toBe('items.detail');
      expect(view.querySelector('.detail')?.textContent?.trim()).toBe(
        'Item 42',
      );
      expect(elSref.classList.contains('is-active')).toBe(true);
      expect(elSref.classList.contains('is-exact')).toBe(true);
      expect(elSref.getAttribute('aria-current')).toBe('page');
      expect(nav.status.active).toBe(true);
      expect(nav.status.exact).toBe(false);
      expect(nav.transitions.current?.name).toBe('items.detail');
      expect(nav.transitions.params.id).toBe('42');
      expect(nav.transitions.includes('items')).toBe(true);

      attrSref.click();
      await tick(30);
      await viewRendered(router);
      await waitForUpdate(nav);

      expect(router.globals.current.name).toBe('about');
      expect(attrSref.classList.contains('attr-active')).toBe(true);
      expect(attrSref.classList.contains('attr-exact')).toBe(true);
      expect(attrSref.getAttribute('aria-current')).toBe('page');
      expect(elSref.classList.contains('is-active')).toBe(false);
      expect(elSref.hasAttribute('aria-current')).toBe(false);
      expect(nav.status.active).toBe(false);
    });
  });

  describe('headless mode (no location or urlRules plugins)', () => {
    it('navigates via stateService.go() and uiSref clicks without URL plugins', async () => {
      const router = createRuntimeRouter(
        [
          {
            name: 'first',
            component: () => html`<div class="first">First</div>`,
          },
          {
            name: 'second',
            component: () => html`<div class="second">Second</div>`,
          },
        ],
        { memory: false, rules: false },
      );

      const nav = document.createElement('rt-headless-nav');
      const { container, view } = mountRouter(router, nav);
      track(router, container);

      expect(router.urlService).toBeUndefined();
      router.start();

      const p1 = router.stateService.go('first');
      await viewRendered(router, p1.transition);
      await waitForUpdate(nav);
      await tick(20);

      expect(view.querySelector('.first')?.textContent).toBe('First');
      expect(nav.transitions.current?.name).toBe('first');

      const btn = nav.querySelector<HTMLButtonElement>('#go-second')!;
      expect(btn.hasAttribute('href')).toBe(false);

      btn.click();
      await tick(30);
      await viewRendered(router);
      await waitForUpdate(nav);

      expect(router.globals.current.name).toBe('second');
      expect(view.querySelector('.second')?.textContent).toBe('Second');
      expect(btn.classList.contains('active')).toBe(true);
      expect(nav.status.exact).toBe(true);
    });
  });

  describe('isolated nested <ui-router> micro-apps', () => {
    it('isolates an embedded lit-ui-router/runtime micro-app inside a runtime host shell', async () => {
      const innerRouter = createRuntimeRouter([
        {
          name: 'widgetHome',
          url: '/widget',
          component: () => html`<div class="widget-home">Widget Home</div>`,
        },
        {
          name: 'widgetSettings',
          url: '/widget/settings',
          component: () =>
            html`<div class="widget-settings">Widget Settings</div>`,
        },
      ]);

      innerRouter.urlService!.rules!.initial({ state: 'widgetHome' });

      const innerHost = new UIRouterLitElement();
      innerHost.uiRouter = innerRouter;
      innerHost.appendChild(new UiView());

      const outerRouter = createRuntimeRouter([
        {
          name: 'shell',
          url: '/shell',
          component: () => html`<div class="outer-shell">${innerHost}</div>`,
        },
        {
          name: 'other',
          url: '/other',
          component: () => html`<div class="outer-other">Other</div>`,
        },
      ]);

      const { container, view: outerView } = mountRouter(outerRouter);
      track(outerRouter, container);
      track(innerRouter);

      outerRouter.start();
      innerRouter.start();

      const pOuter = outerRouter.stateService.go('shell');
      await viewRendered(outerRouter, pOuter.transition);
      await tick(30);
      await viewRendered(innerRouter);

      expect(outerRouter.globals.current.name).toBe('shell');
      expect(innerRouter.globals.current.name).toBe('widgetHome');

      expect(outerView.querySelector('.widget-home')?.textContent).toBe(
        'Widget Home',
      );

      const pInner = innerRouter.stateService.go('widgetSettings');
      await viewRendered(innerRouter, pInner.transition);

      expect(outerRouter.globals.current.name).toBe('shell');
      expect(innerRouter.globals.current.name).toBe('widgetSettings');

      expect(outerView.querySelector('.widget-settings')?.textContent).toBe(
        'Widget Settings',
      );
    });

    it('isolates an embedded lit-ui-router/runtime micro-app inside a @uirouter/core host shell', async () => {
      const innerRouter = createRuntimeRouter([
        {
          name: 'micro',
          url: '/micro',
          component: () => html`<div class="micro-app">Micro App</div>`,
        },
      ]);

      const innerHost = new UIRouterLitElement();
      innerHost.uiRouter = innerRouter;
      innerHost.appendChild(new UiView());

      const outerRouter = new CoreUIRouterLit();
      outerRouter.plugin(coreMemoryLocationPlugin);

      const hostState: CoreLitStateDeclaration = {
        name: 'host',
        url: '/host',
        component: () => html`<div class="core-host">${innerHost}</div>`,
      };

      outerRouter.stateRegistry.register(hostState);

      const container = document.createElement('div');
      const outerHost = document.createElement('ui-router');
      outerHost.uiRouter = outerRouter;
      const outerView = document.createElement('ui-view');
      outerHost.appendChild(outerView);
      container.appendChild(outerHost);
      document.body.appendChild(container);
      track(outerRouter, container);
      track(innerRouter);

      outerRouter.start();
      innerRouter.start();

      await outerRouter.stateService.go('host');
      await tick(30);
      await innerRouter.stateService.go('micro');
      await viewRendered(innerRouter);

      expect(outerRouter.globals.current.name).toBe('host');
      expect(innerRouter.globals.current.name).toBe('micro');
      expect(outerView.querySelector('.micro-app')?.textContent).toBe(
        'Micro App',
      );
    });
  });
});
