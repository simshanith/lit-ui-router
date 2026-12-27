import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { html, LitElement } from 'lit';
import { customElement } from 'lit/decorators.js';
import { Transition } from '@uirouter/core';

import {
  TransitionCallback,
  TransitionController,
  TransitionControllerOptions,
} from '../transition-controller.js';
import { withRouterSync } from '../context.js';
import '../ui-router.register.js';
import { UIRouterLit } from '../core.js';
import { LitStateDeclaration } from '../interface.js';
import {
  createTestRouter,
  routerGo,
  tick,
  waitForUpdate,
} from './test-utils.js';

@customElement('test-transition-controller-host')
class TransitionControllerHost extends LitElement {
  controller?: TransitionController;

  renderCount = 0;

  createRenderRoot() {
    return this;
  }

  render() {
    this.renderCount++;

    return html`<span>${this.controller?.current?.name ?? ''}</span>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'test-transition-controller-host': TransitionControllerHost;
  }
}

const testStates: LitStateDeclaration[] = [
  { name: 'a', url: '/a' },
  { name: 'b', url: '/b/:id' },
  { name: 'b.child', url: '/child' },
];

describe('TransitionController', () => {
  let container: HTMLElement;
  let router: UIRouterLit;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    router = createTestRouter(testStates);
  });

  afterEach(() => {
    container.remove();
  });

  async function mountHost(
    options?: TransitionControllerOptions,
    { withContext = true }: { withContext?: boolean } = {},
  ) {
    const host = document.createElement('test-transition-controller-host');
    host.controller = new TransitionController(host, options);

    if (withContext) {
      const uiRouterEl = document.createElement('ui-router');
      uiRouterEl.uiRouter = router;
      container.appendChild(uiRouterEl);
      await waitForUpdate(uiRouterEl);
      uiRouterEl.appendChild(host);
    } else {
      container.appendChild(host);
    }

    await waitForUpdate(host);

    return host;
  }

  describe('router discovery', () => {
    it('should discover the router from an ancestor ui-router', async () => {
      const host = await mountHost();
      expect(host.controller!.router).toBe(router);
    });

    it('should use an explicitly provided router without context', async () => {
      const host = await mountHost({ router }, { withContext: false });
      expect(host.controller!.router).toBe(router);

      await routerGo(router, 'a');
      await waitForUpdate(host);
      expect(host.textContent).toContain('a');
    });

    it('should be a no-op without a router', async () => {
      const host = await mountHost(undefined, { withContext: false });

      expect(host.controller!.router).toBeUndefined();
      expect(host.controller!.params).toEqual({});
      expect(host.controller!.current).toBeUndefined();
      expect(host.controller!.includes('a')).toBe(false);
    });
  });

  describe('host updates', () => {
    it('should request a host update on every successful transition', async () => {
      const host = await mountHost();
      const initialRenderCount = host.renderCount;

      await routerGo(router, 'a');
      await waitForUpdate(host);

      expect(host.renderCount).toBeGreaterThan(initialRenderCount);
      expect(host.textContent).toContain('a');

      await routerGo(router, 'b', { id: '42' });
      await waitForUpdate(host);

      expect(host.textContent).toContain('b');
    });

    it('should synchronize once when the host connects', async () => {
      await routerGo(router, 'a');

      const callback = vi.fn<TransitionCallback>();
      const host = await mountHost({ callback });

      expect(callback).toHaveBeenCalledTimes(1);
      const [transition, reason] = callback.mock.calls[0];
      expect(reason).toBe('hostConnected');
      expect(transition).toBeInstanceOf(Transition);
      expect(host.textContent).toContain('a');
    });
  });

  describe('callback', () => {
    it('should invoke the callback with the transition and reason', async () => {
      const callback = vi.fn<TransitionCallback>();
      await mountHost({ callback });
      callback.mockClear();

      await routerGo(router, 'a');

      expect(callback).toHaveBeenCalledTimes(1);
      const [transition, reason] = callback.mock.calls[0];
      expect(reason).toBe('onSuccess');
      expect(transition?.to().name).toBe('a');
    });

    it('should respect hook match criteria', async () => {
      const callback = vi.fn<TransitionCallback>();
      await mountHost({ callback, criteria: { to: 'b' } });
      callback.mockClear();

      await routerGo(router, 'a');
      expect(callback).not.toHaveBeenCalled();

      await routerGo(router, 'b', { id: '1' });
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('should observe additional transition events', async () => {
      const callback = vi.fn<TransitionCallback>();
      await mountHost({ callback, events: ['onStart', 'onSuccess'] });
      callback.mockClear();

      await routerGo(router, 'a');

      const reasons = callback.mock.calls.map(([, reason]) => reason);
      expect(reasons).toEqual(['onStart', 'onSuccess']);
    });

    it('should allow onBefore callbacks to cancel a transition', async () => {
      await routerGo(router, 'a');

      await mountHost({
        events: ['onBefore'],
        criteria: { to: 'b' },
        callback: () => false,
      });

      await router.stateService.go('b', { id: '1' }).catch(() => {});
      await tick();

      expect(router.globals.current.name).toBe('a');
    });
  });

  describe('inside withRouterSync', () => {
    const read = ({ controller }: TransitionControllerHost) => ({
      router: controller!.router,
      globals: controller!.globals,
      current: controller!.current?.name,
      id: controller!.params.id,
      includes: controller!.includes('b'),
      transition: controller!.transition,
    });

    // copies: core stamps a declaration with the state of the router it joins
    const createScoped = () =>
      createTestRouter(testStates.map((state) => ({ ...state })));

    const nothingRead = {
      router: undefined,
      globals: undefined,
      current: undefined,
      id: undefined,
      includes: false,
      transition: undefined,
    };

    it('reads before connect what the first client render reads', async () => {
      await routerGo(router, 'b', { id: '7' });
      const host = document.createElement('test-transition-controller-host');
      host.controller = new TransitionController(host);
      const served = withRouterSync(router, () => read(host));
      expect(read(host)).toEqual(nothingRead);

      const uiRouterEl = document.createElement('ui-router');
      uiRouterEl.uiRouter = router;
      container.appendChild(uiRouterEl);
      await waitForUpdate(uiRouterEl);
      let first: ReturnType<typeof read> | undefined;
      const render = host.render.bind(host);

      host.render = () => {
        first ??= read(host);

        return render();
      };

      uiRouterEl.appendChild(host);
      await waitForUpdate(host);

      expect(served).toMatchObject({ current: 'b', id: '7', includes: true });
      expect(first).toEqual(served);
      expect(served.router).toBe(router);
      expect(first!.transition).toBe(served.transition);
      expect(served.transition?.to().name).toBe('b');
    });

    it('stays inert on a connected host with no <ui-router>', async () => {
      await routerGo(router, 'b', { id: '7' });

      const host = await mountHost(undefined, { withContext: false });

      expect(withRouterSync(router, () => read(host))).toEqual(nothingRead);
    });

    it('keeps a connected host on the nearest <ui-router>', async () => {
      const scoped = createScoped();
      await routerGo(scoped, 'b', { id: '7' });
      await routerGo(router, 'a');
      const outer = document.createElement('ui-router');
      outer.uiRouter = scoped;
      container.appendChild(outer);
      await waitForUpdate(outer);
      container = outer;

      const host = await mountHost();

      expect(withRouterSync(scoped, () => read(host))).toEqual({
        router,
        globals: router.globals,
        current: 'a',
        id: undefined,
        includes: false,
        transition: router.globals.successfulTransitions.peekTail(),
      });
    });

    it('leaves the transition of a connected explicit router alone', async () => {
      const scoped = createScoped();
      await routerGo(scoped, 'b', { id: '7' });

      const host = await mountHost(
        { router, events: ['onError'] },
        { withContext: false },
      );

      await routerGo(router, 'a');

      // connected before any success, and told only of errors
      expect(host.controller!.transition).toBeUndefined();
      expect(withRouterSync(scoped, () => read(host))).toMatchObject({
        router,
        current: 'a',
        transition: undefined,
      });
    });

    it('reads the scope again once a host that found no router disconnects', async () => {
      await routerGo(router, 'b', { id: '7' });
      const host = await mountHost(undefined, { withContext: false });
      host.remove();

      expect(withRouterSync(router, () => read(host))).toMatchObject({
        router,
        current: 'b',
      });
    });

    it('keeps the router a disconnected host had', async () => {
      const scoped = createScoped();
      await routerGo(scoped, 'b', { id: '7' });
      await routerGo(router, 'a');
      const host = await mountHost();
      const { transition } = host.controller!;
      host.remove();

      expect(withRouterSync(scoped, () => read(host))).toMatchObject({
        router,
        current: 'a',
        transition,
      });
    });
  });

  describe('lifecycle cleanup', () => {
    it('should deregister hooks when the host disconnects', async () => {
      const callback = vi.fn<TransitionCallback>();
      const host = await mountHost({ callback });
      callback.mockClear();

      host.remove();
      await tick();

      await routerGo(router, 'a');
      expect(callback).not.toHaveBeenCalled();
    });

    it('should re-register hooks and synchronize when the host reconnects', async () => {
      const callback = vi.fn<TransitionCallback>();
      const host = await mountHost({ callback });
      const parent = host.parentElement!;

      host.remove();
      await tick();
      await routerGo(router, 'a');
      callback.mockClear();

      parent.appendChild(host);
      await waitForUpdate(host);

      // Synchronized with the transition that completed while disconnected
      expect(callback).toHaveBeenCalledTimes(1);
      const [transition, reason] = callback.mock.calls[0];
      expect(reason).toBe('hostConnected');
      expect(transition?.to().name).toBe('a');

      callback.mockClear();
      await routerGo(router, 'b', { id: '7' });
      expect(callback).toHaveBeenCalledTimes(1);
    });

    it('should keep its router when it reconnects outside any provider', async () => {
      const callback = vi.fn<TransitionCallback>();
      const host = await mountHost({ callback });

      host.remove();
      await tick();
      container.appendChild(host);
      await waitForUpdate(host);

      expect(host.controller!.router).toBe(router);
      callback.mockClear();
      await routerGo(router, 'a');
      expect(callback).toHaveBeenCalledTimes(1);
    });
  });

  describe('accessors', () => {
    it('should expose current state, params, and transition', async () => {
      const host = await mountHost();

      await routerGo(router, 'b', { id: '42' });

      const controller = host.controller!;
      expect(controller.current?.name).toBe('b');
      expect(controller.params.id).toBe('42');
      expect(controller.transition).toBeInstanceOf(Transition);
      expect(controller.transition!.to().name).toBe('b');
      expect(controller.globals).toBe(router.globals);
    });

    it('should delegate includes() to the state service', async () => {
      const host = await mountHost();

      await routerGo(router, 'b.child', { id: '42' });

      const controller = host.controller!;
      expect(controller.includes('b')).toBe(true);
      expect(controller.includes('b.**')).toBe(true);
      expect(controller.includes('a')).toBe(false);
    });
  });
});
