import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RejectType, type RawParams } from '@uirouter/core';
import {
  html,
  LitElement,
  nothing,
  type ReactiveController,
  render,
} from 'lit';
import { customElement } from 'lit/decorators.js';
import { cache } from 'lit/directives/cache.js';
import { classMap } from 'lit/directives/class-map.js';

import {
  SrefStatusController,
  type SrefStatusControllerOptions,
} from '../sref-status-controller.js';
import { srefHref } from '../sref-href.js';
import { withRouterSync } from '../context.js';
import '../ui-router.register.js';
import '../ui-view.register.js';
import type { UIRouterLit } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import {
  createTestRouter,
  defer,
  routerGo,
  tick,
  waitForUpdate,
} from './test-utils.js';

/** the host of the brief's example: classMap plus aria-current, light DOM */
@customElement('test-sref-status-host')
class SrefStatusHost extends LitElement {
  controller?: SrefStatusController;

  locked = false;

  renderCount = 0;

  createRenderRoot() {
    return this;
  }

  render() {
    this.renderCount++;
    const status = this.controller;

    return html`<a
      class=${classMap({
        'nav-link': true,
        active: status?.active ?? false,
        disabled: this.locked,
      })}
      aria-current=${status?.ariaCurrent() ?? nothing}
      >Users</a
    >`;
  }
}

/** a host that builds its own controller, for template-driven lifecycles */
@customElement('test-sref-status-link')
class SrefStatusLink extends LitElement {
  readonly status = new SrefStatusController(this, { state: 'users' });

  createRenderRoot() {
    return this;
  }

  render() {
    return html`<a class=${classMap({ active: this.status.active })}>Users</a>`;
  }
}

/** container mode inside a shadow root: the links below feed the controller */
@customElement('test-sref-status-section')
class SrefStatusSection extends LitElement {
  readonly status = new SrefStatusController(this);

  render() {
    return html`<a href=${srefHref('users')}>Users</a>
      <span class=${classMap({ active: this.status.active })}></span>`;
  }
}

/** routed into a `<ui-view>`, so `relative` defaults to the view's state */
@customElement('test-sref-status-relative')
class SrefStatusRelative extends LitElement {
  readonly status = new SrefStatusController(this, { state: '.detail' });

  createRenderRoot() {
    return this;
  }

  render() {
    return html`<a class=${classMap({ active: this.status.active })}
      >Detail</a
    >`;
  }
}

/** a host that is not a LitElement: no render root, updates counted by hand */
class PlainHost extends HTMLElement {
  // declared before the controller: its constructor calls addController
  private readonly controllers: ReactiveController[] = [];

  readonly status = new SrefStatusController(this);

  updates = 0;

  addController(controller: ReactiveController): void {
    this.controllers.push(controller);
  }

  removeController(): void {}

  requestUpdate(): void {
    this.updates++;
  }

  get updateComplete(): Promise<boolean> {
    return Promise.resolve(true);
  }

  connectedCallback(): void {
    this.controllers.forEach((controller) => controller.hostConnected?.());
  }
}

customElements.define('test-sref-status-plain', PlainHost);

declare global {
  interface HTMLElementTagNameMap {
    'test-sref-status-plain': PlainHost;
    'test-sref-status-host': SrefStatusHost;
    'test-sref-status-link': SrefStatusLink;
    'test-sref-status-section': SrefStatusSection;
    'test-sref-status-relative': SrefStatusRelative;
  }
}

let slowGate = defer();

let slowerGate = defer();

const states: LitStateDeclaration[] = [
  { name: 'home', url: '/home' },
  {
    name: 'users',
    url: '/users',
    component: () =>
      html`<test-sref-status-relative></test-sref-status-relative>`,
  },
  { name: 'users.detail', url: '/:userId' },
  {
    name: 'slow',
    url: '/slow',
    resolve: [{ token: 'gate', resolveFn: () => slowGate.promise }],
  },
  {
    name: 'slower',
    url: '/slower',
    resolve: [{ token: 'gate', resolveFn: () => slowerGate.promise }],
  },
  { name: 'refused', url: '/refused', onEnter: () => false },
  {
    name: 'broken',
    url: '/broken',
    resolve: [{ token: 'nope', resolveFn: () => Promise.reject(new Error()) }],
  },
];

describe('SrefStatusController', () => {
  let container: HTMLElement;
  let router: UIRouterLit;

  beforeEach(() => {
    slowGate = defer();
    slowerGate = defer();
    container = document.createElement('div');
    document.body.appendChild(container);
    router = createTestRouter(states);
  });

  afterEach(async () => {
    container.remove();
    await tick(10);
    router?.dispose();
    await tick();
  });

  /** a `<ui-router>` with the router already provided */
  async function mountRouter(): Promise<HTMLElement> {
    const uiRouter = document.createElement('ui-router');
    uiRouter.uiRouter = router;
    container.appendChild(uiRouter);
    await waitForUpdate(uiRouter);
    router.start();
    await tick();

    return uiRouter;
  }

  async function mountHost(
    options?: SrefStatusControllerOptions,
    { withContext = true }: { withContext?: boolean } = {},
  ): Promise<SrefStatusHost> {
    const host = document.createElement('test-sref-status-host');
    host.controller = new SrefStatusController(host, options);

    if (withContext) {
      (await mountRouter()).appendChild(host);
    } else {
      container.appendChild(host);
    }

    await waitForUpdate(host);

    return host;
  }

  const anchor = (host: Element) => host.querySelector('a')!;

  async function goTo(state: string, params?: RawParams) {
    await routerGo(router, state, params);
    await tick(20);
  }

  describe('status', () => {
    it('tracks active and exact through transitions', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      expect(controller.router).toBe(router);
      expect(controller.active).toBe(false);
      expect(controller.exact).toBe(false);

      await goTo('users');
      await waitForUpdate(host);
      expect(controller.active).toBe(true);
      expect(controller.exact).toBe(true);
      expect(controller.status!.targetStates).toHaveLength(1);
      expect(controller.targetStates[0].name()).toBe('users');
      expect(anchor(host).classList.contains('active')).toBe(true);
      expect(anchor(host).getAttribute('aria-current')).toBe('page');

      await goTo('users.detail', { userId: 1 });
      await waitForUpdate(host);
      expect(controller.active).toBe(true);
      expect(controller.exact).toBe(false);
      expect(anchor(host).hasAttribute('aria-current')).toBe(false);

      await goTo('home');
      await waitForUpdate(host);
      expect(controller.active).toBe(false);
      expect(anchor(host).classList.contains('active')).toBe(false);
      expect(anchor(host).classList.contains('nav-link')).toBe(true);
    });

    it('reports entering while a transition is pending', async () => {
      const host = await mountHost({ state: 'slow' });
      const controller = host.controller!;

      const navigation = router.stateService.go('slow');
      await tick(5);
      expect(controller.entering).toBe(true);
      expect(controller.exiting).toBe(false);
      expect(controller.active).toBe(false);

      slowGate.resolve();
      await navigation;
      await tick(20);
      expect(controller.entering).toBe(false);
      expect(controller.exact).toBe(true);
    });

    it('reports exiting while a transition is pending', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      await goTo('users');

      const navigation = router.stateService.go('slow');
      await tick(5);
      expect(controller.exiting).toBe(true);
      expect(controller.entering).toBe(false);

      slowGate.resolve();
      await navigation;
      await tick(20);
      expect(controller.exiting).toBe(false);
      expect(controller.active).toBe(false);
    });

    it('settles again after a transition fails', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      await goTo('users');

      const errors: unknown[] = [];
      router.stateService.defaultErrorHandler((error) => errors.push(error));
      await router.stateService.go('broken').catch(() => {});
      await tick(20);
      expect(errors).toEqual([
        expect.objectContaining({ type: RejectType.ERROR }),
      ]);
      expect(controller.active).toBe(true);
      expect(controller.entering).toBe(false);
      expect(controller.exiting).toBe(false);
    });

    it('ignores a superseded transition that rejects after its successor succeeded', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      await goTo('users');

      router.stateService.defaultErrorHandler(() => {});
      const superseded = router.stateService.go('slow');
      await tick();
      await goTo('home');
      expect(controller.active).toBe(false);

      slowGate.resolve();
      await expect(superseded).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await tick(20);
      expect(router.stateService.is('home')).toBe(true);
      expect(controller.active).toBe(false);
      await waitForUpdate(host);
      expect(anchor(host).classList.contains('active')).toBe(false);
    });

    it('keeps the successor in flight when its predecessor rejects as superseded', async () => {
      const host = await mountHost({ state: 'users' });
      const exiting = host.controller!;
      const entering = new SrefStatusController(host, { state: 'slower' });
      await goTo('users');

      router.stateService.defaultErrorHandler(() => {});
      const superseded = router.stateService.go('slow');
      await tick();
      const successor = router.stateService.go('slower');
      await tick(5);

      slowGate.resolve();
      await expect(superseded).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await tick(20);
      expect(entering.entering).toBe(true);
      expect(exiting.exiting).toBe(true);
      expect(exiting.active).toBe(true);

      slowerGate.resolve();
      await successor;
      await tick(20);
      expect(entering.entering).toBe(false);
      expect(entering.exact).toBe(true);
      expect(exiting.exiting).toBe(false);
      expect(exiting.active).toBe(false);
    });

    it('settles on the router when the successor aborts while its predecessor is parked', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      await goTo('users');

      router.stateService.defaultErrorHandler(() => {});
      const superseded = router.stateService.go('slow');
      await tick();
      await router.stateService.go('refused').catch(() => {});
      await tick(20);
      expect(controller.active).toBe(true);
      expect(controller.exiting).toBe(false);

      slowGate.resolve();
      await expect(superseded).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await tick(20);
      expect(router.stateService.is('users')).toBe(true);
      expect(controller.active).toBe(true);
      expect(controller.exiting).toBe(false);
    });

    it('settles on the router when a transition parked before its start aborts after another succeeded', async () => {
      const host = await mountHost({ state: 'users' });
      const home = new SrefStatusController(host, { state: 'home' });
      await goTo('users');

      const beforeGate = defer();
      router.transitionService.onBefore(
        { to: 'refused' },
        () => beforeGate.promise,
      );
      router.stateService.defaultErrorHandler(() => {});
      const aborted = router.stateService.go('refused');
      await tick();
      await goTo('home');

      beforeGate.resolve();
      await expect(aborted).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });
      await tick(20);
      expect(router.stateService.is('home')).toBe(true);
      expect(host.controller!.active).toBe(false);
      expect(home.active).toBe(true);
    });

    it('reads the router while a transition parked before its start is in flight', async () => {
      const host = await mountHost({ state: 'users' });
      const home = new SrefStatusController(host, { state: 'home' });
      await goTo('users');

      const beforeGate = defer();
      router.transitionService.onBefore(
        { to: 'slower' },
        () => beforeGate.promise,
      );
      const parked = router.stateService.go('slower');
      await tick();
      await goTo('home');

      beforeGate.resolve();
      await tick(20);
      expect(router.stateService.is('home')).toBe(true);
      expect(router.globals.transition?.to().name).toBe('slower');
      expect(host.controller!.active).toBe(false);
      expect(home.active).toBe(true);

      slowerGate.resolve();
      await parked;
    });

    it('settles on the router when a transition issued from the last onFinish aborts', async () => {
      const host = await mountHost({ state: 'users' });
      const home = new SrefStatusController(host, { state: 'home' });
      await goTo('users');

      let aborted: Promise<unknown> | undefined;
      router.transitionService.onFinish({ to: 'home' }, () => {
        queueMicrotask(() => {
          aborted = router.stateService.go('refused');
        });
      });
      router.stateService.defaultErrorHandler(() => {});
      await goTo('home');

      await expect(aborted).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });
      await tick(20);
      expect(router.stateService.is('home')).toBe(true);
      expect(host.controller!.active).toBe(false);
      expect(home.active).toBe(true);
    });

    it('follows a state registered after the host connected', async () => {
      const host = await mountHost({ state: 'late' });
      const controller = host.controller!;
      expect(controller.active).toBe(false);

      router.stateRegistry.register({ name: 'late', url: '/late' });
      await tick();
      await goTo('late');
      expect(controller.exact).toBe(true);
    });

    it('matches params', async () => {
      const host = await mountHost({
        state: 'users.detail',
        params: { userId: 1 },
      });

      const controller = host.controller!;

      await goTo('users.detail', { userId: 2 });
      expect(controller.active).toBe(false);

      await goTo('users.detail', { userId: 1 });
      expect(controller.active).toBe(true);
    });
  });

  describe('router discovery', () => {
    it('computes the status at construction with an explicit router', async () => {
      router.start();
      await goTo('users');

      const host = document.createElement('test-sref-status-host');

      const controller = new SrefStatusController(host, {
        state: 'users',
        router,
      });

      // no <ui-router> ancestor, no DOM: the status is there already
      expect(controller.status).toBeDefined();
      expect(controller.exact).toBe(true);
      expect(controller.router).toBe(router);

      host.controller = controller;
      container.appendChild(host);
      await waitForUpdate(host);
      expect(anchor(host).classList.contains('active')).toBe(true);

      await goTo('home');
      await waitForUpdate(host);
      expect(controller.active).toBe(false);
    });

    it('warns once and stays inert without a router', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        const host = await mountHost(
          { state: 'users' },
          { withContext: false },
        );

        const controller = host.controller!;

        expect(controller.router).toBeUndefined();
        expect(controller.status).toBeUndefined();
        expect(controller.active).toBe(false);
        expect(controller.exact).toBe(false);
        expect(controller.entering).toBe(false);
        expect(controller.exiting).toBe(false);
        expect(controller.targetStates).toEqual([]);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0]?.[0]).toBe(
          'lit-ui-router: new SrefStatusController() on <test-sref-status-host> ' +
            'found no <ui-router> ancestor, so it will never be marked active. ' +
            'Wrap this subtree in <ui-router>, or pass a router explicitly.',
        );

        host.remove();
        await tick();
        container.appendChild(host);
        await waitForUpdate(host);
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        warn.mockRestore();
      }
    });

    it('seeks the router again when the host moves to another tree', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      expect(controller.router).toBe(router);

      const other = createTestRouter(states);
      const otherElement = document.createElement('ui-router');
      otherElement.uiRouter = other;
      container.appendChild(otherElement);
      await waitForUpdate(otherElement);
      other.start();
      await tick();

      host.remove();
      await tick();
      otherElement.appendChild(host);
      await waitForUpdate(host);
      expect(controller.router).toBe(other);

      await routerGo(other, 'users');
      await tick(20);
      expect(controller.exact).toBe(true);
      other.dispose();
    });

    it('defaults `relative` to the enclosing view state', async () => {
      const uiRouter = await mountRouter();
      const uiView = document.createElement('ui-view');
      uiRouter.appendChild(uiView);
      await waitForUpdate(uiView);

      await goTo('users');
      const routed = uiView.querySelector('test-sref-status-relative')!;
      // `.detail` resolved against the view's `users` context
      expect(routed.status.targetStates[0].name()).toBe('users.detail');
      expect(routed.status.active).toBe(false);

      await goTo('users.detail', { userId: 1 });
      await waitForUpdate(routed);
      expect(routed.status.exact).toBe(true);
      expect(anchor(routed).classList.contains('active')).toBe(true);
    });
  });

  describe('a relative name without a base', () => {
    it('throws on connect outside any `<ui-view>`, as core does', async () => {
      const uiRouter = await mountRouter();
      const routed = document.createElement('test-sref-status-relative');

      expect(() => uiRouter.appendChild(routed)).toThrow(
        "No reference point given for path '.detail'",
      );
    });
  });

  describe('container mode', () => {
    it('watches the srefHref links in the host template', async () => {
      const uiRouter = await mountRouter();
      const section = document.createElement('test-sref-status-section');
      uiRouter.appendChild(section);
      await waitForUpdate(section);
      await tick(20);

      expect(section.status.targetStates[0].name()).toBe('users');
      expect(section.status.active).toBe(false);

      await goTo('users.detail', { userId: 1 });
      await waitForUpdate(section);
      expect(section.status.active).toBe(true);
      expect(
        section.shadowRoot!.querySelector('span')!.classList.contains('active'),
      ).toBe(true);

      await goTo('home');
      await waitForUpdate(section);
      expect(section.status.active).toBe(false);
    });

    it('drops a link the moment its part leaves', async () => {
      const uiRouter = await mountRouter();
      const host = document.createElement('test-sref-status-plain');
      uiRouter.appendChild(host);

      const links = (users: boolean) =>
        html`${users ? html`<a href=${srefHref('users')}>Users</a>` : nothing}`;

      render(links(true), host);
      await tick(20);

      await goTo('users');
      expect(host.status.active).toBe(true);

      const updates = host.updates;
      render(links(false), host);
      await tick();

      // at once, without a further transition
      expect(host.status.active).toBe(false);
      expect(host.status.targetStates).toEqual([]);
      expect(host.updates).toBeGreaterThan(updates);
    });

    it('gathers links from a host that has no render root', async () => {
      const uiRouter = await mountRouter();
      const host = document.createElement('test-sref-status-plain');
      uiRouter.appendChild(host);
      render(html`<a href=${srefHref('users')}>Users</a>`, host);
      await tick(20);

      expect(host.updates).toBeGreaterThan(0);
      expect(host.status.targetStates[0].name()).toBe('users');

      await goTo('users');
      expect(host.status.exact).toBe(true);
    });
  });

  describe('retarget', () => {
    it('replaces the watched state', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      await goTo('home');
      expect(controller.active).toBe(false);

      controller.retarget({ state: 'home' });
      await waitForUpdate(host);
      expect(controller.active).toBe(true);
      expect(controller.targetStates[0].name()).toBe('home');
      expect(anchor(host).classList.contains('active')).toBe(true);

      controller.retarget({ state: 'users.detail', params: { userId: 1 } });
      await goTo('users.detail', { userId: 1 });
      expect(controller.exact).toBe(true);
    });

    it('switches to container mode when the state is dropped', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      await goTo('home');

      controller.retarget({});
      const links = document.createElement('div');
      host.appendChild(links);
      render(html`<a href=${srefHref('home')}>Home</a>`, links);
      await tick(20);

      expect(controller.targetStates.map((t) => t.name())).toEqual(['home']);
      expect(controller.active).toBe(true);
    });
  });

  describe('ariaCurrent', () => {
    it('writes page on exact by default and nothing otherwise', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      expect(controller.ariaCurrent()).toBe(nothing);

      await goTo('users');
      expect(controller.ariaCurrent()).toBe('page');

      await goTo('users.detail', { userId: 1 });
      expect(controller.ariaCurrent()).toBe(nothing);
    });

    it('takes a token or a per-state object', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;

      await goTo('users');
      expect(controller.ariaCurrent('step')).toBe('step');
      expect(
        controller.ariaCurrent({ exact: 'true', active: 'location' }),
      ).toBe('true');
      expect(controller.ariaCurrent({ exact: false })).toBe(nothing);
      // the object form still defaults `exact`
      expect(controller.ariaCurrent({ active: 'location' })).toBe('page');

      await goTo('users.detail', { userId: 1 });
      expect(
        controller.ariaCurrent({ exact: 'page', active: 'location' }),
      ).toBe('location');
      expect(controller.ariaCurrent('step')).toBe(nothing);
    });

    it('treats null from an untyped caller as omitted', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;

      await goTo('users');
      // @ts-expect-error outside the type, but untyped callers can pass it
      expect(controller.ariaCurrent(null)).toBe('page');

      await goTo('users.detail', { userId: 1 });
      // @ts-expect-error outside the type, but untyped callers can pass it
      expect(controller.ariaCurrent(null)).toBe(nothing);
    });
  });

  describe('host updates', () => {
    it('does not re-render when a transition leaves the status alone', async () => {
      const host = await mountHost({ state: 'users' });
      const requestUpdate = vi.spyOn(host, 'requestUpdate');

      await goTo('home');
      expect(requestUpdate).not.toHaveBeenCalled();

      await goTo('users');
      expect(requestUpdate).toHaveBeenCalled();
      requestUpdate.mockRestore();
    });

    it('re-renders when only the params of an inactive state change', async () => {
      const host = await mountHost({
        state: 'users.detail',
        params: { userId: 1 },
      });

      const controller = host.controller!;
      await goTo('home');
      const requestUpdate = vi.spyOn(host, 'requestUpdate');

      controller.retarget({ state: 'users.detail', params: { userId: 2 } });
      expect(requestUpdate).toHaveBeenCalledTimes(1);
      expect(controller.targetStates[0].params().userId).toBe(2);
      expect(controller.active).toBe(false);
      requestUpdate.mockRestore();
    });

    it('re-renders when the watched state changes between two inactive ones', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      await goTo('home');
      const requestUpdate = vi.spyOn(host, 'requestUpdate');

      controller.retarget({ state: 'slow' });
      expect(requestUpdate).toHaveBeenCalledTimes(1);
      expect(controller.targetStates[0].name()).toBe('slow');
      expect(controller.active).toBe(false);
      requestUpdate.mockRestore();
    });
  });

  describe('lifecycle', () => {
    it('deregisters on disconnect and resumes on reconnect', async () => {
      const host = await mountHost({ state: 'users' });
      const controller = host.controller!;
      const parent = host.parentElement!;

      host.remove();
      await tick();
      const requestUpdate = vi.spyOn(host, 'requestUpdate');
      await goTo('users');
      expect(requestUpdate).not.toHaveBeenCalled();
      // the last status survives the disconnect
      expect(controller.active).toBe(false);
      requestUpdate.mockRestore();

      parent.appendChild(host);
      await waitForUpdate(host);
      expect(controller.exact).toBe(true);
      expect(anchor(host).classList.contains('active')).toBe(true);

      await goTo('home');
      await waitForUpdate(host);
      expect(controller.active).toBe(false);
    });

    // deregistering stops the next start, not a settlement already subscribed
    it('ignores a transition that settles after the host left', async () => {
      const host = await mountHost({ state: 'slow' });
      const controller = host.controller!;
      const parent = host.parentElement!;

      const going = router.stateService.go('slow');
      await tick();
      expect(controller.entering).toBe(true);
      host.remove();
      await tick();

      const requestUpdate = vi.spyOn(host, 'requestUpdate');
      slowGate.resolve();
      await going;
      await tick(20);
      expect(requestUpdate).not.toHaveBeenCalled();
      expect(controller.active).toBe(false);
      requestUpdate.mockRestore();

      parent.appendChild(host);
      await waitForUpdate(host);
      expect(controller.exact).toBe(true);
      expect(anchor(host).classList.contains('active')).toBe(true);
    });

    it('stops and restarts with a cached fragment', async () => {
      const uiRouter = await mountRouter();
      const wrapper = document.createElement('div');
      uiRouter.appendChild(wrapper);

      const template = (show: boolean) =>
        html`${cache(
          show
            ? html`<test-sref-status-link></test-sref-status-link>`
            : nothing,
        )}`;

      render(template(true), wrapper);
      const link = wrapper.querySelector('test-sref-status-link')!;
      await waitForUpdate(link);

      render(template(false), wrapper);
      await tick();
      await goTo('users');
      expect(link.status.active).toBe(false);

      render(template(true), wrapper);
      await waitForUpdate(link);
      expect(wrapper.querySelector('test-sref-status-link')).toBe(link);
      expect(link.status.exact).toBe(true);
      expect(anchor(link).classList.contains('active')).toBe(true);
    });
  });

  describe('outside a connection', () => {
    it('leaves the first refresh to render after a status read before connect', async () => {
      const host = document.createElement('test-sref-status-plain');

      expect(host.status.active).toBe(false);
      expect(host.updates).toBe(0);

      (await mountRouter()).appendChild(host);

      expect(host.updates).toBe(1);
    });

    it('stays inert on a connected host with no <ui-router>, even inside withRouterSync', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        router.start();
        await goTo('users');
        const host = document.createElement('test-sref-status-link');

        withRouterSync(router, () => {
          container.appendChild(host);
          expect(host.status.router).toBeUndefined();
          expect(host.status.active).toBe(false);
        });

        expect(warn).toHaveBeenCalledTimes(1);
        await waitForUpdate(host);
        expect(host.status.router).toBeUndefined();
        expect(anchor(host).classList.contains('active')).toBe(false);
      } finally {
        warn.mockRestore();
      }
    });
  });
});
